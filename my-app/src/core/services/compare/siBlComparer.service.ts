import type { ChecklistItem, CheckMethod, CompareProfile, ForbiddenPhrase, HeadingRule } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { RegionRuleKind, TaughtBlForm, TemplateRegion } from "@/core/models/compare/blForm.model";
import type { SiBlCheck, SiBlDiffPart, SiBlResult, SiBlStatus } from "@/core/models/compare/siBl.model";
import type { BlFieldValue, FieldValue, LayoutItem, Located, Segment, SiBlFieldDef, TextRun } from "@/core/models/compare/siBlField.model";
import { BlConsistencyService, type ReferenceTotals, type Tonnage } from "./blConsistency.service";
import { BlSpelling } from "./blSpelling";
import { BlFieldExtractorService, type BlDocument } from "./blFieldExtractor.service";
import { BlForms } from "./blForms";
import { ContinuationService } from "./continuation.service";
import { PhrasePattern } from "./phrasePattern";
import { DocLayoutService } from "./docLayout.service";
import { ExactTextService, type ExactOptions } from "./exactText.service";
import { SI_BL_FIELDS } from "./siBlFields";
import { SiFieldExtractorService, type SiDocument, type SiGoodsSection } from "./siFieldExtractor.service";
import { SiBlValueService, type DiffOp } from "./siBlValue.service";
import { TemplateBoxes } from "./templateBoxes";
import { BOX_FIELD_IDS, TemplateRules, type RegionReading } from "./templateRules";

type Evidence = { si: Located[]; bl: Located[] };
/** BL goods lines taken together, as one run. */
type GoodsWindow = { block: Segment[]; segments: Segment[]; run: TextRun };
/** How one SI goods line was found on the BL; `segments` are the BL goods lines it used. */
type GoodsLineMatch = { kind: "matched" | "moved" | "changed" | "missing"; si: TextRun; bl?: TextRun; ops?: DiffOp[];
  located: Located[]; segments: Segment[] };
/** The document checked against: its name in notes, and how to read a field from it. */
type Reference = { name: string; isSi: boolean; field: (field: SiBlFieldDef) => FieldValue | null;
  /** SI description lines starting with "*" that no party box claims ("*TEL: … / e-mails" under XN.214's goods). */
  unclaimed?: TextRun[] };

/**
 * Compares an SI against its BL, field by field. Each document is first split
 * into headings and the content under them; the BL is the reference and each
 * SI value is checked against the BL box with the same meaning.
 */
/** Where the expected text of a rule ticked for this comparison comes from. */
const PROFILE_RULE = "กฎที่เลือกเพิ่ม";
/**
 * Free time written with its number of days: "21 DAYS FREE TIME AT DESTINATION", "21 DAYS FREE DEMURRAGE AND 10 DAYS
 * FREE DETENTION", "21 DAYS DETENTION & DEMURRAGE", "Applicable free time 21 da ys" (MAERSK, read with a space).
 */
const FREE_DAYS = /\b(\d{1,3})\s*D\s?A\s?Y\s?S?\s+(?:OF\s+)?(?:COMBINED\s+)?(?:FREE\b|DETENTION\b|DEMURR?AGE\b)|\bFREE\s*TIME\s*(?:OF\s*)?:?\s*(\d{1,3})\s*D\s?A\s?Y/gi;
/** A goods line that is a short label and its value: "GROSS WT.: 1392 KG.", "DESTINATION: INDIA". */
const LABELLED_LINE = /^[A-Z][A-Z .\/()'-]{1,24}:\s*\S/i;
/** A container number starting the line (owner code + U/J/Z + 7 digits): "FTAU1108303/KMTC1689617". */
const CONTAINER_LINE = /^[A-Z]{3}[UJZ]\s?\d{6}\s?\d\b/;
/** The carrier's line counting the containers above the goods: "10X20' GP CONTAINERS :-", "5 X 40'HC CONTAINERS:". */
const CONTAINER_SUMMARY = /^\s*(?:IN\s+)?\d+\s*X\s*\d{2}'?\s*(?:GP|HC|HQ|DC|DV|RF|RH|OT|FR|DRY|STD)?\s*CONTAINERS?\s*(?::\s*-?)?\s*$/i;
/** Headings of a whole part of the goods, whose next line is their content, not a sibling label. */
const SECTION_TITLE = /\b(?:MARKS|DESCRIPTION|GOODS|PARTICULARS|CONTAINS?|COMMODITY|REMARKS?|ATTACHMENT|AGENT'?S?|DESTINATION\s+OFFICE)\b/i;

export class SiBlComparerService {
  private readonly siReader = new SiFieldExtractorService();
  private readonly blReader = new BlFieldExtractorService();
  private readonly consistency = new BlConsistencyService();
  /** How strict "exact" and "numberExact" are for the comparison running (ticked rules). */
  private writing: { exact: ExactOptions; ignoreThousands: boolean; spellingWords: string[] } = { exact: {}, ignoreThousands: false, spellingWords: [] };

  /** `whole`: the full values compared, when `evidence` marks only the differing words inside them. */
  private static check(base: Omit<SiBlCheck, "siPage" | "blPage" | "siRects" | "blRects">, siPage: number,
    evidence: Evidence, whole?: Evidence): SiBlCheck {
    const pages = (located: Located[]) => located.map(entry => entry.page);
    const rects = (located: Located[]) => located.map(entry => entry.rect);
    return {
      ...base, siPage: evidence.si[0]?.page ?? whole?.si[0]?.page ?? siPage, blPage: evidence.bl[0]?.page ?? whole?.bl[0]?.page ?? null,
      siRects: rects(evidence.si), blRects: evidence.bl.length ? rects(evidence.bl) : undefined,
      siRectPages: pages(evidence.si), blRectPages: evidence.bl.length ? pages(evidence.bl) : undefined,
      ...(whole?.si.length ? { siFieldRects: rects(whole.si), siFieldRectPages: pages(whole.si) } : {}),
      ...(whole?.bl.length ? { blFieldRects: rects(whole.bl), blFieldRectPages: pages(whole.bl) } : {}),
    };
  }

  /** True when the text came from OCR (a scan) rather than a PDF text layer. */
  private static isOcr(run: TextRun): boolean {
    return run.spans.length > 0 && run.spans.every(span => !span.item.fontName);
  }

  private static readonly OCR_NOTE = "คำที่ต่างกันเล็กน้อยอาจเป็นเพราะ OCR อ่านเอกสารสแกนผิด โปรดตรวจด้วยตา";

  /**
   * Status from a word diff: SI words absent from the BL conflict; BL-only words need a look.
   * On a scanned BL, near-identical word pairs (HAOHUA / HAQOHUA) need a look rather than conflict.
   */
  private static diffStatus(ops: DiffOp[], ocr = false, plurals = false): { status: SiBlStatus; ocrDoubt: boolean; plural: boolean } {
    const explained = ocr ? SiBlValueService.ocrLookalikes(ops) : new Set<number>();
    const twins = plurals ? SiBlComparerService.pluralTwins(ops) : new Set<number>();
    if (ops.some((op, index) => op.op === "missing" && !explained.has(index) && !twins.has(index))) {
      return { status: "conflict", ocrDoubt: false, plural: false };
    }
    return { status: ops.some(op => op.op !== "same") ? "review" : "matched", ocrDoubt: explained.size > 0, plural: twins.size > 0 };
  }

  private static joinNotes(...notes: (string | undefined)[]): string | undefined {
    return notes.filter(Boolean).join(" · ") || undefined;
  }

  /**
   * Highlights the differing words. A side with none gets its whole value, unless `outlined` (the
   * whole value is drawn as an outline anyway, so a fill would wrongly read as "differs").
   */
  private static diffEvidence(ops: DiffOp[], si: TextRun, bl: TextRun, outlined = false): Evidence {
    const pick = (side: "si" | "bl", run: TextRun, kind: DiffOp["op"]) => {
      const words = ops.filter(op => op.op === kind).map(op => op[side]!);
      return words.length ? words.flatMap(token => DocLayoutService.locate(run, token.start, token.end)) :
        outlined ? [] : DocLayoutService.locateAll(run);
    };
    return { si: pick("si", si, "missing"), bl: pick("bl", bl, "extra") };
  }

  private static wordsNote(ops: DiffOp[], si: string, bl: string, ref: string): string | undefined {
    const words = (kind: DiffOp["op"], side: "si" | "bl", text: string) =>
      ops.filter(op => op.op === kind).map(op => text.slice(op[side]!.start, op[side]!.end));
    const missing = words("missing", "si", si);
    const extra = words("extra", "bl", bl);
    const notes = [missing.length ? `คำใน${ref}ที่ไม่มีใน BL ที่ตรวจ: ${missing.join(" ")}` : "",
      extra.length ? `คำใน BL ที่ตรวจที่ไม่มีใน${ref}: ${extra.join(" ")}` : ""].filter(Boolean);
    return notes.length ? notes.join(" · ") : undefined;
  }

  /** Every character the same except where lines break; a scanned BL only gets "check by eye", since OCR misreads characters. */
  private static exactCheck(base: Pick<SiBlCheck, "id" | "label" | "expected" | "actual">, si: FieldValue, bl: BlFieldValue,
    ref: string, options: ExactOptions = {}, spellingWords: string[] = []): SiBlCheck {
    const result = ExactTextService.compare(si.run, bl.run, options);
    if (result.status === "matched") return SiBlComparerService.check({ ...base, status: "matched" }, si.page, { si: si.located, bl: bl.located });
    const ocr = SiBlComparerService.isOcr(bl.run);
    // Every difference is an SI misspelling the BL put right (SHENGHAI -> SHANGHAI): a person confirms, it is not a BL error.
    const corrected = BlSpelling.corrected(result.missing.join(" "), result.extra.join(" "), spellingWords);
    const spellingNote = corrected ? `${ref.trim()} น่าจะสะกดผิด: ${corrected.map(pair => `${pair.si} (BL เขียน ${pair.bl})`).join(" · ")} ` +
      "BL แก้ให้ถูกแล้ว โปรดยืนยันว่ายอมรับได้" : undefined;
    return SiBlComparerService.check({ ...base, status: ocr || corrected ? "review" : result.status, diff: result.parts,
      changes: result.changes, note: SiBlComparerService.joinNotes(spellingNote, SiBlComparerService.exactNote(ref),
        ocr ? SiBlComparerService.OCR_NOTE : undefined) }, si.page,
    { si: result.si, bl: result.bl }, { si: si.located, bl: bl.located });
  }

  /** One line on the rule; the differences themselves are listed one by one beside it (`changes`). */
  private static exactNote(ref: string): string {
    return `ช่องนี้ต้องพิมพ์เหมือน ${ref.trim()} ทุกตัวอักษร (ขึ้นบรรทัดใหม่ตรงไหนก็ได้)`;
  }

  private compareField(field: SiBlFieldDef, si: FieldValue, bl: BlFieldValue, ref: string, method: CheckMethod = "auto"): SiBlCheck {
    const expected = si.run.text.trim();
    const actual = bl.run.text.trim();
    const base = { id: field.id, label: field.label, expected, actual };
    if (!actual) {
      return SiBlComparerService.check({ ...base, status: "missing", note: "พบช่องนี้ใน BL แต่ไม่มีข้อความ" }, si.page,
        { si: si.located, bl: bl.emptyBox ? [bl.emptyBox] : [] });
    }
    if (method === "exact") return SiBlComparerService.exactCheck(base, si, bl, ref, this.writing.exact, this.writing.spellingWords);
    if (method === "numberExact") {
      const siWritten = SiBlValueService.numberText(si.run.text);
      const blWritten = SiBlValueService.numberText(bl.run.text);
      // Zeros at the end of the decimals don't count (111,360.000 = 111,360.00, as reviewers accept);
      // the thousands comma does (203360.000 is wrong), unless a ticked rule lets it pass.
      const trim = (written: string | null) => {
        const short = written?.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") ?? null;
        return short !== null && this.writing.ignoreThousands ? short.replace(/,/g, "") : short;
      };
      const same = siWritten !== null && trim(siWritten) === trim(blWritten);
      return SiBlComparerService.check({ ...base, status: same ? "matched" : "conflict",
        diff: same ? undefined : [{ kind: "missing", text: siWritten ?? si.run.text }, { kind: "extra", text: blWritten ?? bl.run.text }],
        note: same ? undefined : SiBlValueService.number(si.run.text) === SiBlValueService.number(bl.run.text) ?
          "ค่าเท่ากัน แต่รูปแบบการเขียนตัวเลขต่างกัน (ตั้งให้เขียนเหมือนกันทุกตัว)" : `ตัวเลขไม่ตรงกับ${ref}` },
      si.page, { si: si.located, bl: bl.located });
    }
    const ocr = SiBlComparerService.isOcr(bl.run);
    const ops = SiBlValueService.diff(SiBlValueService.tokens(si.run.text, field.ignore), SiBlValueService.tokens(bl.run.text, field.ignore));
    const diff = SiBlValueService.parts(ops, si.run.text, bl.run.text);
    if (field.kind === "text") {
      const { status, ocrDoubt } = SiBlComparerService.diffStatus(ops, ocr);
      return SiBlComparerService.check({ ...base, status, diff: status === "matched" ? undefined : diff,
        note: SiBlComparerService.joinNotes(SiBlComparerService.wordsNote(ops, si.run.text, bl.run.text, ref),
          ocrDoubt ? SiBlComparerService.OCR_NOTE : undefined) }, si.page,
      status === "matched" ? { si: si.located, bl: bl.located } : SiBlComparerService.diffEvidence(ops, si.run, bl.run, true),
      status === "matched" ? undefined : { si: si.located, bl: bl.located });
    }
    const siValue = SiBlValueService.normalized(field.kind, si.run.text);
    const blValue = SiBlValueService.normalized(field.kind, bl.run.text);
    const evidence = { si: si.located, bl: bl.located };
    // A draft printed before loading leaves the day as XX ("XX.NOV.2026", "XX/11/2026") or says "** NOT FINAL **":
    // nothing to compare yet.
    if (field.kind === "date" && blValue === null && /\bXX\b|\bNOT\s+FINAL\b/i.test(actual)) {
      return SiBlComparerService.check({ ...base, status: "review",
        note: `BL ยังไม่ใส่วันที่ (${actual.replace(/\s+/g, " ")}) ปกติของ draft ก่อนเรือออก โปรดตรวจวันที่อีกครั้งใน BL ฉบับจริง` }, si.page, evidence);
    }
    if (siValue === null || blValue === null) {
      return SiBlComparerService.check({ ...base, status: "review",
        note: `อ่านค่า${siValue === null ? ref : " BL ที่ตรวจ"} ในรูปแบบที่ใช้เทียบไม่ได้ โปรดตรวจด้วยคน` }, si.page, evidence);
    }
    // Codes, dates and figures get no OCR leniency beyond digit lookalikes: one wrong digit
    // in a voyage or weight is exactly the mistake this check exists to catch.
    if (siValue === blValue) return SiBlComparerService.check({ ...base, status: "matched" }, si.page, evidence);
    return SiBlComparerService.check({ ...base, status: field.differenceNeedsReview ? "review" : "conflict", diff,
      note: field.differenceNeedsReview }, si.page, evidence);
  }

  /**
   * The customer's way of writing weights in the goods (see CompareProfile.weightWording): the net weight in full
   * ("N.W.: 201,600.00 KGS" became "NETT WEIGHT : 201,600.00 KGS" on ONE YY.186 / YY.221) and no "G.W." line the
   * carrier added. A BL with no net weight at all is the net check's to report.
   */
  private checkWeightWording(si: OcrPageModel[], blDoc: BlDocument, tonnes: Tonnage[] = []): SiBlCheck[] {
    const siText = si.map(page => page.text).join("\n");
    const abbreviation = (letter: "N" | "G") => new RegExp(`\\b${letter}\\s*\\.\\s*W\\s*\\.?\\s*:?\\s*[\\d,.]+\\s*KGS?\\b`, "gi");
    // The SI's net weight, so a per-pallet "NETT WEIGHT: 1260 KGS" in the marks is not taken for the total.
    const siNet = tonnes.find(weight => weight.from.startsWith("NET "))?.value;
    const find = (pattern: RegExp, total = false) => {
      for (const run of blDoc.rows) {
        for (const match of run.text.matchAll(pattern)) {
          const kgs = SiBlValueService.number(match[0].replace(/^[^\d]*/, ""));
          if (total && siNet !== undefined && (kgs === null || Math.abs(kgs / 1000 - siNet) > 0.0005)) continue;
          return { text: match[0], located: DocLayoutService.locate(run, match.index!, match.index! + match[0].length) };
        }
      }
      return null;
    };
    const full = find(/\bNET+\s+WEIGHT\s*:?\s*[\d,.]+\s*KGS?\b/gi, true);
    const inSi = (letter: "N" | "G") => abbreviation(letter).test(siText);
    const shortNet = inSi("N") ? null : find(abbreviation("N"));
    const shortGross = inSi("G") ? null : find(abbreviation("G"));
    if (!full && !shortNet) return [];
    const wrong = [...(!full && shortNet ? [{ found: shortNet, fix: "เขียนเต็มเป็น NETT WEIGHT : … KGS" }] : []),
      ...(shortGross ? [{ found: shortGross, fix: "ลบบรรทัด G.W. ออก (SI ไม่มี)" }] : [])];
    return [SiBlComparerService.check({ id: "weightWording", label: "การเขียนน้ำหนักในช่องสินค้า",
      expected: "NETT WEIGHT : (น้ำหนักสุทธิ) KGS · ไม่มี G.W.", expectedFrom: PROFILE_RULE,
      actual: [full?.text, ...wrong.map(entry => entry.found.text)].filter(Boolean).join(" · "),
      status: wrong.length ? "conflict" : "matched",
      note: wrong.length ? wrong.map(entry => `BL เขียน ${entry.found.text.trim()}: ${entry.fix}`).join(" · ") : undefined },
    1, { si: [], bl: (wrong.length ? wrong.map(entry => entry.found) : [full!]).flatMap(entry => entry.located) })];
  }

  /** Each "N DAYS FREE …" on these pages: the number and where it is. */
  private static freeDays(pages: OcrPageModel[]): { days: number; text: string; located: Located[] }[] {
    return pages.flatMap(page => {
      const run = DocLayoutService.run(DocLayoutService.items(page));
      return [...run.text.matchAll(FREE_DAYS)].map(match => ({ days: Number(match[1] ?? match[2]), text: match[0].replace(/\s+/g, " ").trim(),
        located: DocLayoutService.locate(run, match.index!, match.index! + match[0].length) }));
    });
  }

  /**
   * The free time the SI asks for ("ISSUE OBL 21 DAYS FREE TIME AT DESTINATION", "PLEASE SHOW ON OBL: 21 DAY FREE TIME")
   * must be on the BL with the same number of days. How the carrier words it is the reviewers' call (RCL's
   * "21 DAYS FREE DEMURRAGE" was accepted), the number is not: KMTC YY.163 went out without it.
   */
  private checkFreeTime(si: OcrPageModel[], bl: OcrPageModel[]): SiBlCheck[] {
    const asked = SiBlComparerService.freeDays(si)[0];
    if (!asked) return [];
    const base = { id: "freeTime", label: "Free time ที่ SI ขอ", expected: asked.text };
    const shown = SiBlComparerService.freeDays(bl);
    if (!shown.length) {
      return [SiBlComparerService.check({ ...base, actual: "", status: "missing",
        note: `SI ขอให้ BL แสดง ${asked.days} วัน free time แต่ไม่พบใน BL โปรดให้สายเรือเพิ่ม` }, asked.located[0]?.page ?? 1,
      { si: asked.located, bl: [] })];
    }
    const other = shown.filter(entry => entry.days !== asked.days);
    return [SiBlComparerService.check({ ...base, actual: shown.map(entry => entry.text).join(" · "), status: other.length ? "conflict" : "matched",
      note: other.length ? `SI ขอ ${asked.days} วัน แต่ BL เขียน ${other.map(entry => entry.days).join(", ")} วัน` : undefined },
    asked.located[0]?.page ?? 1, { si: asked.located, bl: (other.length ? other : shown).flatMap(entry => entry.located) })];
  }

  /**
   * Goods lines that are a heading with nothing after it ("PRODUCTION DATE:" directly followed by
   * "GROSS WEIGHT:"). Checked on the BL alone: the SI may leave the same heading empty, yet the
   * BL must carry the value (XN.214 draft 1).
   */
  /** The first line under `segment` in its column, past any rules, if it is close (within three lines). */
  private lineBelow(blDoc: BlDocument, segment: Segment): Segment | undefined {
    const lineHeight = segment.bottom - segment.y;
    let floor = segment.bottom;
    const below = blDoc.segments.filter(other => other.page === segment.page && other.y >= segment.bottom - lineHeight * 0.2 &&
      other.x < segment.right && other.right > segment.x && other !== segment).sort((a, b) => a.y - b.y);
    for (const other of below) {
      if (other.y - floor > lineHeight * 1.5) return undefined;
      if (!DocLayoutService.isSeparator(other)) return other;
      floor = other.bottom;
    }
    return undefined;
  }

  private checkBlankFields(blDoc: BlDocument): SiBlCheck[] {
    const heading = /^[A-Z][A-Z0-9 .\/&()'-]{1,40}:$/i;
    const blanks = this.blReader.goodsBlocks(blDoc).flatMap(block => block.filter((segment, index) => {
      if (!heading.test(segment.text.trim())) return false;
      const valueBeside = blDoc.segments.some(other => other !== segment && other.page === segment.page &&
        other.row === segment.row && other.x > segment.right && other.x - segment.right < 0.05);
      // The value may follow a rule ("AGENT'S AT DESTINATION:" / "-----" / "OCEAN NETWORK EXPRESS (CHINA)", ONE YY.186).
      const next = block.slice(index + 1).find(candidate => !DocLayoutService.isSeparator(candidate)) ?? this.lineBelow(blDoc, segment);
      if (valueBeside) return false;
      if (!next || heading.test(next.text.trim())) return true;
      // A label list in the marks: "DOP:" followed by "GROSS WT.: 1392 KG." leaves DOP empty too (CANVAS YP.119).
      // Not a section title ("DESCRIPTION OF GOODS:" then "COMMODITY: …"), whose next line is its content.
      // Or the marks end on the label and the container list follows ("DOP:" then "FTAU1108303/KMTC1689617", KMTC YY.163).
      return !SECTION_TITLE.test(segment.text) && (LABELLED_LINE.test(next.text.trim()) || CONTAINER_LINE.test(next.text.trim())) &&
        Math.abs(next.x - segment.x) < 0.01;
    }));
    return blanks.map((segment, index) => SiBlComparerService.check({
      id: `blank-${index}`, label: "หัวข้อที่ไม่มีข้อมูลใน BL", expected: `${segment.text.trim()} (ต้องมีข้อมูล)`, expectedFrom: "กฎของระบบ",
      actual: segment.text.trim(), status: "missing",
      note: `ใน BL หัวข้อ ${segment.text.trim().replace(/:$/, "")} ไม่มีข้อมูลตามหลัง โปรดตรวจว่าต้องใส่ค่าหรือไม่`,
    }, 1, { si: [], bl: DocLayoutService.locateAll(segment.run) }));
  }

  /**
   * "SHIPPED ON BOARD BY <vessel> AT <port>" on the BL must name the SI's vessel and port of
   * loading. The BL must carry it when the SI asks for an "ON BOARD" date (B/LS TO SHOW "ON BOARD" DATE);
   * otherwise a BL without it is fine.
   */
  private checkOnboardNotation(ref: Reference, blDoc: BlDocument): SiBlCheck[] {
    const id = "onboardNotation";
    const label = "Shipped on board notation";
    const field = (fieldId: string) => SI_BL_FIELDS.find(candidate => candidate.id === fieldId)!;
    const siVessel = ref.field(field("vessel"));
    const siPort = ref.field(field("loading"));
    if (!siVessel || !siPort) return [];
    const siAsks = ref.isSi && Boolean(ref.field(field("onboard")));
    // The SI has no such line: it is put together from the SI's vessel and port of loading.
    const expected = `SHIPPED ON BOARD BY ${siVessel.run.text.trim()} AT ${siPort.run.text.trim()}`;
    const expectedFrom = `ระบบประกอบจากชื่อเรือและ Port of loading ใน${ref.name}`;
    // The notation is built from these two SI values, so they are what the SI side marks, named as such.
    const siLocated = [...siVessel.located, ...siPort.located];
    const siLabel = (parts: string[]) => `${label} ← ${parts.join(" / ")} ใน${ref.name}`;
    const found = this.blReader.shippedOnBoard(blDoc);
    // The carrier's own "Shipped On Board" box with the date, port and vessel (KMTC "Date Oct.10,2026 PENANG,
    // MALAYSIA / ZHONG GU YING KOU 2607N"): reviewers accept it in place of the line. A box with the date alone
    // ("SHIPPED ON BOARD 29-11-2026", ONE YY.186) is not enough: they asked for the line.
    const box = found || !siAsks ? null : this.blReader.onBoardBox(blDoc);
    const boxWords = new Set(SiBlValueService.tokens(box?.text ?? "").map(token => token.key));
    const portWord = SiBlValueService.tokens(siPort.run.text)[0]?.key;
    const voyage = siVessel.run.text.match(/\b\d{2,}[A-Z]{0,2}\b(?!.*\b\d{2,}[A-Z]{0,2}\b)/i)?.[0].toUpperCase();
    if (box && ((portWord && boxWords.has(portWord)) || (voyage && boxWords.has(voyage)))) {
      return [SiBlComparerService.check({ id, label, siLabel: siLabel(["Vessel", "Port of loading"]), expected, expectedFrom,
        actual: box.text, status: "review",
        note: "BL ไม่มีข้อความ SHIPPED ON BOARD BY ... AT ... แต่มีช่อง Shipped On Board ของฟอร์มพร้อมวันที่ โปรดตรวจว่าวันที่ ชื่อเรือ และท่าเรือในช่องนั้นถูกต้อง" },
      siVessel.page, { si: siLocated, bl: box.located })];
    }
    if (!found) {
      return siAsks ? [SiBlComparerService.check({ id, label, siLabel: siLabel(["Vessel", "Port of loading"]), expected, expectedFrom, actual: "", status: "missing",
        note: "ไม่พบข้อความ SHIPPED ON BOARD BY ... AT ... ใน BL (SI ขอให้ BL แสดงวันที่ ON BOARD)" }, siVessel.page, { si: siLocated, bl: [] })] : [];
    }
    const ocr = SiBlComparerService.isOcr(found.vessel.run);
    const siVesselKey = SiBlValueService.vessel(siVessel.run.text) ?? "";
    const blVesselKey = SiBlValueService.vessel(found.vessel.run.text) ?? "";
    // The carrier prints the vessel the cargo actually went on (a feeder, a later voyage), not always the SI's:
    // a different vessel is told, not flagged. The line itself, its port and its date are what reviewers ask for.
    const vesselDiffers = siVesselKey !== blVesselKey;
    const vesselStatus: SiBlStatus = "matched";
    // A notation without "AT <port>" names the vessel only; the port of loading box is checked on its own.
    const port = found.port ? SiBlComparerService.diffStatus(SiBlValueService.diff(SiBlValueService.tokens(siPort.run.text, ["PORT"]),
      SiBlValueService.tokens(found.port.run.text, ["PORT"])), ocr) : { status: "matched" as SiBlStatus, ocrDoubt: false };
    const rank: Record<SiBlStatus, number> = { matched: 0, review: 1, missing: 2, conflict: 3 };
    // Asked for an on-board date, the BL must show it somewhere: a dated notation or the on-board date box
    // (OOCL YN.168 draft 1 had neither: "SHIPPED ON BOARD BY OOCL HAMBURG V.172N AT PENANG, MALAYSIA ON").
    const onboardBox = siAsks && !found.dated ? this.blReader.field(blDoc, field("onboard")) : null;
    const undated = siAsks && !found.dated && !onboardBox?.run.text.trim();
    const worst = rank[vesselStatus] >= rank[port.status] ? vesselStatus : port.status;
    const status = undated && rank[worst] < rank.conflict ? "conflict" : worst;
    // Only the SI value that differs is marked (a wrong vessel does not mark the port of loading too).
    const wrong = [...(vesselStatus !== "matched" ? [{ name: "Vessel", located: siVessel.located }] : []),
      ...(port.status !== "matched" ? [{ name: "Port of loading", located: siPort.located }] : [])];
    const marked = wrong.length ? wrong : [{ name: "Vessel", located: siVessel.located }, { name: "Port of loading", located: siPort.located }];
    return [SiBlComparerService.check({ id, label, siLabel: siLabel(marked.map(part => part.name)), expected, expectedFrom, status,
      actual: `SHIPPED ON BOARD BY ${found.vessel.run.text.trim()}${found.port ? ` AT ${found.port.run.text.trim()}` : ""}`,
      note: SiBlComparerService.joinNotes(vesselDiffers ? `ชื่อเรือ/เที่ยวเรือต่างจาก${ref.name} (สายเรือพิมพ์เรือที่ขึ้นจริง ไม่นับเป็นข้อผิด)` : undefined,
        port.status === "conflict" ? `ท่าเรือต้นทางไม่ตรงกับ${ref.name}` : undefined,
        port.ocrDoubt ? SiBlComparerService.OCR_NOTE : undefined, found.port ? undefined : "BL ไม่ได้ระบุท่าเรือในข้อความนี้ (ระบุแค่ชื่อเรือ)",
        undated ? `ข้อความนี้ไม่มีวันที่ขึ้นเรือ และช่องวันที่ On board ก็ว่าง แต่${ref.name} ขอให้ BL แสดงวันที่ ON BOARD โปรดให้สายเรือเติม (เช่น ON XX NOV 2026)` : undefined) },
    siVessel.page, { si: marked.flatMap(part => part.located), bl: [...found.vessel.located, ...(found.port?.located ?? [])] })];
  }

  /** The reference's value printed anywhere on the BL, under whatever heading ("PREPAID" in "OCEAN FREIGHT PREPAID"). */
  private checkPresent(id: string, label: string, value: FieldValue, blDoc: BlDocument): SiBlCheck {
    const expected = value.run.text.trim();
    const found = this.blReader.findPhrase(blDoc, expected);
    return SiBlComparerService.check({ id, label, expected, actual: found?.run.text ?? "", status: found ? "matched" : "missing",
      note: found ? "ตรวจแค่ว่ามีใน BL (หัวข้ออะไรก็ได้)" : "ไม่พบค่านี้ที่ใดเลยใน BL" }, value.page, { si: value.located, bl: found?.located ?? [] });
  }

  /** Adds where each document's heading for the value is, so the viewer can mark heading and value together. */
  private static withHeadings(check: SiBlCheck, si: FieldValue, bl?: BlFieldValue | null): SiBlCheck {
    const siHeading = si.heading ?? [];
    const blHeading = bl?.heading ?? [];
    return { ...check,
      ...(siHeading.length ? { siHeadingRects: siHeading.map(entry => entry.rect), siHeadingRectPages: siHeading.map(entry => entry.page) } : {}),
      ...(blHeading.length ? { blHeadingRects: blHeading.map(entry => entry.rect), blHeadingRectPages: blHeading.map(entry => entry.page) } : {}) };
  }

  /** SI continuation lines whose stars no party box ends with. */
  private unclaimedContinuation(siDoc: SiDocument, blocks: { marker: string; lines: TextRun[] }[]): TextRun[] {
    const claimed = new Set(["consignee", "notify"].map(id => this.siReader.field(siDoc, SI_BL_FIELDS.find(field => field.id === id)!))
      .map(value => value ? ContinuationService.marker(value.run.text) : null).filter(Boolean));
    return blocks.filter(block => !claimed.has(block.marker)).flatMap(block => block.lines);
  }

  /** A BL box ending in "*" / "**", with the goods-area lines that continue it (see ContinuationService). */
  private blField(doc: BlDocument, field: SiBlFieldDef, siValue?: string): BlFieldValue | null {
    const value = this.blReader.field(doc, field, siValue);
    if (!value || field.kind !== "text") return value;
    return this.followBl(doc, value);
  }

  /** A BL value ending in "*" / "**" / "CN>", with the lines that continue it, link by link (see ContinuationService). */
  private followBl<T extends FieldValue>(doc: BlDocument, value: T): T {
    if (!ContinuationService.marker(value.run.text)) return value;
    const blocks = this.blReader.goodsBlocks(doc);
    // A continuation may end in another marker (ONE: the box ends "CN>", the "CN>" lines end "…**",
    // and the "**BUYER'S …" lines follow): each link is followed once.
    let current = value;
    const followed = new Set<string>();
    for (let marker = ContinuationService.marker(current.run.text); marker && !followed.has(marker); marker = ContinuationService.marker(current.run.text)) {
      followed.add(marker);
      const own = new Set(doc.segments.filter(segment => current.run.spans.some(span => segment.run.spans.some(other => other.item === span.item))));
      const next = ContinuationService.extend(current, found => {
        const goods = ContinuationService.blLines(blocks, found);
        return (goods.length ? goods : ContinuationService.boxLines(doc.blocks, found, own, doc.headings)).map(segment => segment.run);
      });
      if (next === current) break;
      current = next;
    }
    return current;
  }

  /** The port box an empty place-of-receipt / place-of-delivery box stands for on a port-to-port BL. */
  private static readonly PORT_OF: Record<string, string> = { receipt: "loading", delivery: "discharge" };

  /**
   * MAERSK leaves "Place of Receipt" and "Place of Delivery" empty on a port-to-port BL ("Applicable only
   * when document used as Multimodal Transport B/L"). When the SI's place is the same as its port and the
   * BL's port box shows it, the empty box is right; otherwise a person decides. Null: not that case.
   */
  private portToPort(field: SiBlFieldDef, si: FieldValue, ref: Reference, blDoc: BlDocument): SiBlCheck | null {
    const portId = SiBlComparerService.PORT_OF[field.id];
    if (!portId || !field.optionalOnBl) return null;
    const portField = SI_BL_FIELDS.find(candidate => candidate.id === portId)!;
    const siPort = ref.field(portField);
    const blPort = this.blReader.field(blDoc, portField, siPort?.run.text);
    const same = (a?: string, b?: string) => Boolean(a && b) &&
      SiBlValueService.diff(SiBlValueService.tokens(a!, field.ignore), SiBlValueService.tokens(b!, field.ignore)).every(op => op.op === "same");
    const expected = si.run.text.trim();
    const matched = same(expected, siPort?.run.text) && same(expected, blPort?.run.text);
    return SiBlComparerService.check({ id: field.id, label: field.label, expected, actual: "", status: matched ? "matched" : "review",
      note: matched ? `BL เว้นช่องนี้ว่าง (ขนส่งแบบ port-to-port) และช่อง ${portField.label} ใน BL เป็นค่าเดียวกัน` :
        `BL เว้นช่องนี้ว่าง (ขนส่งแบบ port-to-port) แต่${ref.name.trim()}ระบุ ${expected} ซึ่งไม่ใช่ท่าเรือเดียวกัน โปรดตรวจด้วยคน` },
    si.page, { si: si.located, bl: blPort?.located ?? [] });
  }

  private checkField(field: SiBlFieldDef, ref: Reference, blDoc: BlDocument, method: CheckMethod = "auto"): SiBlCheck[] {
    let si = ref.field(field);
    if (!si) return [];
    if (method === "present") return [SiBlComparerService.withHeadings(this.checkPresent(field.id, field.label, si, blDoc), si)];
    const bl = this.blField(blDoc, field, si.run.text);
    // The BL continued this box with a tag ("NP>"); the SI may have put the same rest under DESCRIPTION after a
    // bare "*", without marking the box. Those lines are then this box's too (XN.214: the notify party's TEL and e-mails).
    const raw = bl && field.kind === "text" && ref.unclaimed?.length ? this.blReader.field(blDoc, field, si.run.text) : null;
    if (raw && ContinuationService.trailingTag(raw.run.text) && !ContinuationService.marker(si.run.text)) {
      const run = DocLayoutService.joinRuns([si.run, ...ref.unclaimed!]);
      si = { ...si, run, located: [...si.located, ...ref.unclaimed!.flatMap(line => DocLayoutService.locateAll(line))] };
    }
    const portToPort = bl && !bl.run.text.trim() ? this.portToPort(field, si, ref, blDoc) : null;
    if (portToPort) return [SiBlComparerService.withHeadings(portToPort, si, bl)];
    if (bl) return [SiBlComparerService.withHeadings(this.compareField(field, si, bl, ref.name, method), si, bl)];
    // Optional boxes the SI states are still needed (YY.156 draft 1 left out the NET WEIGHT line the SI asks for).
    if (field.optionalOnBl && field.neededWhenOnSi) {
      const note = `${ref.name.trim()} ระบุค่านี้ไว้ แต่ไม่พบใน BL โปรดให้สายเรือเพิ่ม`;
      return [SiBlComparerService.withHeadings(SiBlComparerService.check({ id: field.id, label: field.label, expected: si.run.text.trim(), actual: "",
        status: "missing", note }, si.page, { si: si.located, bl: [] }), si)];
    }
    if (field.optionalOnBl) return [];
    return [SiBlComparerService.withHeadings(SiBlComparerService.check({ id: field.id, label: field.label, expected: si.run.text.trim(), actual: "",
      status: "review", note: "หาช่องนี้ใน BL ไม่พบ (หัวข้ออาจถูกตราประทับทับหรือ OCR อ่านไม่ออก) โปรดตรวจด้วยคน" },
    si.page, { si: si.located, bl: [] }), si)];
  }

  /**
   * BL goods text one SI line may be printed as: each line, and up to three consecutive lines
   * of one paragraph, because the BL wraps the same words at a different width. Single
   * lines come first, so a line printed as is is matched to itself.
   */
  private static goodsWindows(blocks: Segment[][]): GoodsWindow[] {
    const window = (block: Segment[], segments: Segment[]) =>
      ({ block, segments, run: DocLayoutService.joinRuns(segments.map(segment => segment.run)) });
    const within = [1, 2, 3].flatMap(size => blocks.flatMap(block => block.slice(0, Math.max(0, block.length - size + 1))
      .map((_, start) => window(block, block.slice(start, start + size)))));
    // A column going on over a page (ONE, YY.114: "APOLLO MATERIAL" ends page 1, "CODE:MV33" starts page 2):
    // the last lines of a block and the first lines of the top block in the same column on the next page.
    const across = blocks.flatMap(block => {
      const last = block.at(-1);
      const next = last && blocks.filter(other => other[0] && other[0].page === last.page + 1 && Math.abs(other[0].x - last.x) < 0.02)
        .sort((a, b) => a[0].y - b[0].y)[0];
      if (!next) return [];
      return [[1, 1], [1, 2], [2, 1]].filter(([tail, head]) => block.length >= tail && next.length >= head)
        .map(([tail, head]) => window(block, [...block.slice(-tail), ...next.slice(0, head)]));
    });
    return [...within, ...across];
  }

  /**
   * The windows in the order one SI column should try them: paragraphs holding more of that
   * column's lines first (the same wording may sit in both the marks and the description),
   * then shorter windows.
   */
  private static rankWindows(windows: GoodsWindow[], lines: TextRun[]): GoodsWindow[] {
    const affinity = new Map<Segment[], number>();
    for (const line of lines) {
      const blocks = new Set(windows.filter(window => BlFieldExtractorService.findPhraseIn([window.run], line.text)).map(window => window.block));
      blocks.forEach(block => affinity.set(block, (affinity.get(block) ?? 0) + 1));
    }
    return [...windows].sort((a, b) => (affinity.get(b.block) ?? 0) - (affinity.get(a.block) ?? 0) ||
      a.segments.length - b.segments.length);
  }

  /** A word without its plural S (PALLETS -> PALLET); codes and short words are left alone. */
  private static stem(key: string): string {
    return /^[A-Z]{4,}S$/.test(key) ? key.slice(0, -1) : key;
  }

  /** Missing SI words whose singular or plural is what the BL has instead (PALLET / PALLETS): a look, not an error. */
  private static pluralTwins(ops: DiffOp[]): Set<number> {
    const extra = new Set(ops.filter(op => op.op === "extra").map(op => SiBlComparerService.stem(op.bl!.key)));
    return new Set(ops.flatMap((op, index) => op.op === "missing" && extra.has(SiBlComparerService.stem(op.si!.key)) ? [index] : []));
  }

  private static readonly PLURAL_NOTE = "บางคำต่างกันแค่เอกพจน์/พหูพจน์ (เช่น PALLET / PALLETS) โปรดตรวจว่ายอมรับได้";

  /** Share of words two texts have in common, in order (1 = same words). */
  private static similarity(a: string[], b: string[]): number {
    return a.length + b.length ? 2 * SiBlValueService.coverage(a, b) * a.length / (a.length + b.length) : 0;
  }

  /**
   * One SI goods line, looked up on its own: printed as is in the BL goods table, else
   * printed somewhere else on the BL (moved to another box), else the closest goods line
   * diffed word by word, else not on the BL at all.
   */
  private matchGoodsLine(line: TextRun, windows: GoodsWindow[], blDoc: BlDocument, wholeWords = false): GoodsLineMatch {
    // A window that is exactly the line beats one that merely contains it: a lone "STR" line is
    // the "STR" line of the marks, not the "STR" inside "NATURAL RUBBER STR20".
    const keys = SiBlValueService.tokens(line.text).map(token => token.key).join(" ");
    const whole = (window: GoodsWindow) => SiBlValueService.tokens(window.run.text).map(token => token.key).join(" ") === keys;
    for (const window of [...windows.filter(whole), ...windows.filter(window => !whole(window))]) {
      const found = BlFieldExtractorService.findPhraseIn([window.run], line.text, wholeWords);
      if (!found) continue;
      // Only the BL lines the phrase covers are used; the window may reach past it.
      const items = new Set(found.run.spans.map(span => span.item));
      return { kind: "matched", si: line, bl: found.run, located: found.located,
        segments: window.segments.filter(segment => segment.run.spans.some(span => items.has(span.item))) };
    }
    const elsewhere = this.blReader.findPhrase(blDoc, line.text);
    if (elsewhere) return { kind: "moved", si: line, bl: elsewhere.run, located: elsewhere.located, segments: [] };
    // Scored with plurals folded (the SI's "160 PALLET" is the BL's "160 SHRINKWRAPPED PALLETS", not a lone
    // "PALLET" line), and on a tie the window holding more of the line's words wins.
    const stems = (text: string) => SiBlValueService.tokens(text).map(token => SiBlComparerService.stem(token.key));
    const lineKeys = stems(line.text);
    const best = windows.map(window => {
      const keys = stems(window.run.text);
      return { window, score: SiBlComparerService.similarity(lineKeys, keys), coverage: SiBlValueService.coverage(lineKeys, keys) };
    }).sort((a, b) => b.score - a.score || b.coverage - a.coverage || a.window.segments.length - b.window.segments.length)[0];
    if (!best || best.score < 0.5) return { kind: "missing", si: line, located: [], segments: [] };
    const ops = SiBlValueService.diff(SiBlValueService.tokens(line.text), SiBlValueService.tokens(best.window.run.text));
    return { kind: "changed", si: line, bl: best.window.run, ops, located: DocLayoutService.locateAll(best.window.run),
      segments: best.window.segments };
  }

  /**
   * Marks printed straight after the description, in the same column, need a title of their own: reviewers
   * added "MARKS:" above "STR" when MAERSK ran them on from "PACKING: …" (YN.173), and CANVAS prints
   * "SHIPPING MARKS:". Marks in a column of their own (Evergreen, ONE, KMTC) need none.
   */
  private checkMarksLabel(sections: SiGoodsSection[], blDoc: BlDocument): SiBlCheck[] {
    const marks = sections.find(section => section.id === "marks");
    const description = sections.find(section => section.id === "description");
    if (!marks || !description) return [];
    const blocks = this.blReader.goodsBlocks(blDoc);
    const windows = SiBlComparerService.goodsWindows(blocks);
    const matched = (section: SiGoodsSection) => {
      const lines = section.lines.filter(line => SiBlValueService.tokens(line.text).length);
      const ranked = SiBlComparerService.rankWindows(windows, lines);
      return lines.map(line => this.matchGoodsLine(line, ranked, blDoc)).filter(match => match.kind === "matched");
    };
    const descriptionLines = new Set(matched(description).flatMap(match => match.segments));
    // In the SI's order: a watermark merged into a later line can shift where that line seems to sit.
    const firstMarks = matched(marks)[0]?.segments.sort((a, b) => a.y - b.y)[0];
    // The marks paragraph starts above the SI's first marks line when the BL adds the triangle (STR / 20 / H6).
    const first = firstMarks && blocks.find(candidate => candidate.includes(firstMarks))?.[0];
    // The goods line nearest above it in the same column, a blank line or two away at most.
    const above = first && blocks.flat().filter(segment => segment.page === first.page && Math.abs(segment.x - first.x) < 0.02 &&
      segment.y < first.y && first.y - segment.y < 0.05).sort((a, b) => b.y - a.y)[0];
    if (!first || !above || !descriptionLines.has(above)) return [];
    return [SiBlComparerService.check({ id: "marksLabel", label: "หัวข้อ MARKS ก่อน marks", expected: `MARKS: (บรรทัดก่อน ${first.text.trim()})`,
      expectedFrom: "กฎของระบบ", actual: `${above.text.trim()} / ${first.text.trim()}`, status: "review",
      note: `marks พิมพ์ต่อจากรายละเอียดสินค้าในช่องเดียวกัน (${above.text.trim()} แล้วตามด้วย ${first.text.trim()}) โดยไม่มีหัวข้อ MARKS: คั่น โปรดให้สายเรือเพิ่ม MARKS: ก่อนบรรทัดแรกของ marks` },
    first.page, { si: [], bl: DocLayoutService.locateAll(first.run) })];
  }

  /**
   * Each SI goods column checked line by line, so text the BL moves (to page 2, into the
   * container list, into the consignee box) is still found. BL lines inside the paragraphs
   * that carry the SI's goods but match no SI line are reported as extra.
   */
  private checkGoods(sections: SiGoodsSection[], blDoc: BlDocument, exact: (id: string) => boolean = () => false,
    accounted: (segment: Segment) => boolean = () => false): SiBlCheck[] {
    const blocks = this.blReader.goodsBlocks(blDoc);
    const windows = SiBlComparerService.goodsWindows(blocks);
    return sections.map(section => {
      const lines = section.lines.filter(line => SiBlValueService.tokens(line.text).length);
      const ranked = SiBlComparerService.rankWindows(windows, lines);
      const strict = exact(section.id);
      const matches = lines.map(line => this.matchGoodsLine(line, ranked, blDoc, strict));
      const used = new Set(matches.flatMap(match => match.segments));
      // Lines another check accounts for (a box's "*" continuation, wording the customer asked for,
      // the net weight, the shipped-on-board notation) were added on purpose: they are not extra goods.
      const extras = blocks.filter(block => block.filter(segment => used.has(segment)).length * 2 >= block.length)
        .flatMap(block => block.filter(segment => !used.has(segment) && !accounted(segment)));
      const found = matches.filter(match => match.bl);
      const actual = [...found.map(match => match.bl!.text), ...extras.map(segment => segment.text)].join(" ");
      const base = { id: section.id, label: section.label, expected: section.run.text, actual };
      if (!found.length) {
        return SiBlComparerService.check({ ...base, status: "missing", note: "ไม่พบข้อความส่วนนี้ในตารางสินค้าของ BL" },
          section.page, { si: DocLayoutService.locateAll(section.run), bl: [] });
      }
      const rank: Record<SiBlStatus, number> = { matched: 0, review: 1, missing: 2, conflict: 3 };
      const evidence: Evidence = { si: [], bl: [] };
      const diff: SiBlDiffPart[] = [];
      const missingWords: string[] = [];
      const extraWords: string[] = [];
      const moved: string[] = [];
      let status: SiBlStatus = extras.length ? "review" : "matched";
      let ocrDoubt = false;
      let plural = false;
      const worsen = (next: SiBlStatus) => { if (rank[next] > rank[status]) status = next; };
      for (const match of matches) {
        const exactResult = strict && match.kind === "matched" ? ExactTextService.compare(match.si, match.bl!, this.writing.exact) : null;
        if (exactResult && exactResult.status !== "matched") {
          // Same words, written differently: every character counts for this customer.
          const ocr = SiBlComparerService.isOcr(match.bl!);
          worsen(ocr ? "review" : exactResult.status);
          ocrDoubt ||= ocr;
          diff.push(...exactResult.parts);
          missingWords.push(...exactResult.missing);
          extraWords.push(...exactResult.extra);
          evidence.si.push(...exactResult.si);
          evidence.bl.push(...exactResult.bl);
        } else if (match.kind === "matched") {
          diff.push({ kind: "same", text: match.si.text });
        } else if (match.kind === "moved") {
          worsen("review");
          moved.push(match.si.text);
          diff.push({ kind: "same", text: match.si.text });
          evidence.si.push(...DocLayoutService.locateAll(match.si));
          evidence.bl.push(...match.located);
        } else if (match.kind === "missing") {
          worsen("conflict");
          missingWords.push(match.si.text);
          diff.push({ kind: "missing", text: match.si.text });
          evidence.si.push(...DocLayoutService.locateAll(match.si));
        } else {
          const lineStatus = SiBlComparerService.diffStatus(match.ops!, SiBlComparerService.isOcr(match.bl!), true);
          worsen(lineStatus.status);
          ocrDoubt ||= lineStatus.ocrDoubt;
          plural ||= lineStatus.plural;
          diff.push(...SiBlValueService.parts(match.ops!, match.si.text, match.bl!.text));
          missingWords.push(...match.ops!.filter(op => op.op === "missing").map(op => match.si.text.slice(op.si!.start, op.si!.end)));
          extraWords.push(...match.ops!.filter(op => op.op === "extra").map(op => match.bl!.text.slice(op.bl!.start, op.bl!.end)));
          if (lineStatus.status !== "matched") {
            const lineEvidence = SiBlComparerService.diffEvidence(match.ops!, match.si, match.bl!);
            evidence.si.push(...lineEvidence.si);
            evidence.bl.push(...lineEvidence.bl);
          }
        }
      }
      for (const segment of extras) {
        diff.push({ kind: "extra", text: segment.text });
        extraWords.push(segment.text);
        evidence.bl.push(...DocLayoutService.locateAll(segment.run));
      }
      const note = SiBlComparerService.joinNotes(
        missingWords.length ? `คำใน SI ที่ไม่มีใน BL ที่ตรวจ: ${missingWords.join(" ")}` : undefined,
        extraWords.length ? `คำใน BL ที่ตรวจที่ไม่มีใน SI: ${extraWords.join(" ")}` : undefined,
        moved.length ? `พบใน BL แต่อยู่นอกตารางสินค้า (เช่นช่อง Consignee) โปรดตรวจว่ายอมรับได้: ${moved.join(" / ")}` : undefined,
        ocrDoubt ? SiBlComparerService.OCR_NOTE : undefined, plural ? SiBlComparerService.PLURAL_NOTE : undefined);
      const allEvidence = { si: matches.flatMap(match => DocLayoutService.locateAll(match.si)), bl: found.flatMap(match => match.located) };
      return SiBlComparerService.check({ ...base, status, diff: status === "matched" ? undefined : diff, note }, section.page,
        status === "matched" ? allEvidence : evidence, status === "matched" ? undefined : allEvidence);
    });
  }

  /**
   * The BL text closest to a required wording that isn't there as written: "21 DAYS FREE DEMURAGE AND
   * 10 DAYS…" for "14 DAYS FREE DEMURRAGE AND 14 DAYS…". Only wordings of 4+ words, and only when most
   * words agree, so "PRODUCT OF THAILAND" is not mistaken for "COUNTRY OF ORIGIN: THAILAND". A "{เลข}"
   * slot takes any figure, so only the misspelt words show.
   */
  private static nearPhrase(blDoc: BlDocument, phrase: string): { run: TextRun; ops: DiffOp[] } | null {
    const wanted = PhrasePattern.forNearMatch(phrase, []).wanted;
    if (wanted.length < 4) return null;
    const windows = [...blDoc.rows, ...blDoc.blocks.flatMap(block => [1, 2, 3].flatMap(size =>
      block.slice(0, Math.max(0, block.length - size + 1)).map((_, start) =>
        DocLayoutService.joinRuns(block.slice(start, start + size).map(segment => segment.run)))))];
    let best: { run: TextRun; ops: DiffOp[]; score: number } | null = null;
    for (const run of windows) {
      const { got } = PhrasePattern.forNearMatch(phrase, SiBlValueService.tokens(run.text));
      if (!got.length) continue;
      const ops = SiBlValueService.diff(wanted, got);
      const score = 2 * ops.filter(op => op.op === "same").length / (wanted.length + got.length);
      if (!best || score > best.score) best = { run, ops, score };
    }
    return best && best.score >= 0.6 ? best : null;
  }

  /**
   * The customer's required wordings, and the BL items each was found in (exactly or nearly). A wording
   * with slots ("{เลข} DAYS FREE…") that is there goes to a person with the values the BL has in the
   * slots: the system knows the wording, not the figures agreed for this order.
   */
  private checkPhrases(phrases: string[], blDoc: BlDocument): { checks: SiBlCheck[]; items: LayoutItem[] } {
    const items: LayoutItem[] = [];
    const checks = phrases.map((phrase, index) => {
      const base = { id: `phrase-${index}`, label: "ข้อความที่ BL ต้องมี", expected: phrase, expectedFrom: PROFILE_RULE };
      if (PhrasePattern.hasSlots(phrase)) {
        const pattern = this.blReader.findPattern(blDoc, phrase);
        if (pattern) {
          items.push(...pattern.value.run.spans.map(span => span.item));
          return SiBlComparerService.check({ ...base, actual: pattern.value.run.text, status: "review", manual: true,
            note: `ข้อความถูกต้องตามรูปแบบ · ค่าที่ BL ใส่ในช่องว่าง: ${pattern.values.join(" / ")} · โปรดตรวจว่าตรงกับที่ตกลงไว้ใน order นี้` },
          1, { si: [], bl: pattern.value.located });
        }
      } else {
        const found = this.blReader.findPhrase(blDoc, phrase);
        if (found) {
          items.push(...found.run.spans.map(span => span.item));
          return SiBlComparerService.check({ ...base, actual: found.run.text, status: "matched" }, 1, { si: [], bl: found.located });
        }
      }
      const near = SiBlComparerService.nearPhrase(blDoc, phrase);
      if (!near) {
        return SiBlComparerService.check({ ...base, actual: "", status: "missing",
          note: "ไม่พบข้อความนี้ใน BL ตามที่กำหนดไว้" }, 1, { si: [], bl: [] });
      }
      items.push(...near.run.spans.map(span => span.item));
      const wanted: TextRun = { text: phrase, spans: [] };
      return SiBlComparerService.check({ ...base, actual: near.run.text.trim(), status: "conflict",
        diff: SiBlValueService.parts(near.ops, phrase, near.run.text),
        note: SiBlComparerService.joinNotes("พบข้อความนี้ใน BL แต่เขียนไม่ตรงกับที่กำหนด",
          SiBlComparerService.wordsNote(near.ops, phrase, near.run.text, "ข้อความที่กำหนด")) }, 1,
      SiBlComparerService.diffEvidence(near.ops, wanted, near.run, true), { si: [], bl: DocLayoutService.locateAll(near.run) });
    });
    return { checks, items };
  }

  /**
   * What a person confirms on every BL of this customer (the agent at destination). The system points at
   * the first paragraph holding one of the item's keywords; the person decides. Box titles are not
   * paragraphs ("(7) Forwarding Agent-References" is not an agent).
   */
  private checkChecklist(items: ChecklistItem[], blDoc: BlDocument): { checks: SiBlCheck[]; items: LayoutItem[] } {
    const used: LayoutItem[] = [];
    const checks = items.map((item, index) => {
      const base = { id: `checklist-${index}`, label: item.title, expected: item.title, expectedFrom: PROFILE_RULE, manual: true };
      if (!item.keywords.length) {
        return SiBlComparerService.check({ ...base, actual: "", status: "review", note: "ข้อนี้ให้คนตรวจทุกครั้ง" }, 1, { si: [], bl: [] });
      }
      for (const block of blDoc.blocks) {
        const lines = block.filter(segment => !blDoc.headings.has(segment));
        const keyword = item.keywords.find(word => lines.some(segment => BlFieldExtractorService.findPhraseIn([segment.run], word)));
        if (!keyword) continue;
        const run = DocLayoutService.joinRuns(lines.map(segment => segment.run));
        used.push(...run.spans.map(span => span.item));
        const seen = lines.slice(0, 3).map(segment => segment.text.trim()).join(" / ") + (lines.length > 3 ? " / …" : "");
        // Found: the BL carries it ("ตรงกัน"); the line is pointed at for anyone who wants to read the figures.
        return SiBlComparerService.check({ ...base, manual: undefined, actual: run.text.trim(), status: "matched",
          note: `พบใน BL: ${seen} (เจอคำว่า ${keyword})` }, 1,
        { si: [], bl: DocLayoutService.locateAll(run) });
      }
      // The wording may be a box title ("(7) FOR DELIVERY OF GOODS PLEASE APPLY TO:"): then the box under it is the answer.
      for (const heading of blDoc.headings) {
        const keyword = item.keywords.find(word => BlFieldExtractorService.findPhraseIn([heading.run], word));
        const content = keyword ? DocLayoutService.readingOrder(this.blReader.boxContent(blDoc, heading)) : [];
        if (!keyword || !content.length) continue;
        const run = DocLayoutService.joinRuns(content.map(segment => segment.run));
        used.push(...run.spans.map(span => span.item));
        const seen = content.slice(0, 3).map(segment => segment.text.trim()).join(" / ") + (content.length > 3 ? " / …" : "");
        return SiBlComparerService.check({ ...base, manual: undefined, actual: run.text.trim(), status: "matched",
          note: `พบใน BL: ${seen} (ในช่อง ${heading.text.trim()})` }, 1,
        { si: [], bl: DocLayoutService.locateAll(run) });
      }
      return SiBlComparerService.check({ ...base, actual: "", status: "missing", manual: undefined,
        note: `ไม่พบใน BL (หาจากคำว่า ${item.keywords.join(", ")}) · ถ้า BL ต้องมีข้อนี้ ให้แจ้งสายเรือเพิ่ม` }, 1, { si: [], bl: [] });
    });
    return { checks, items: used };
  }

  /**
   * A customer's forbidden wording: anywhere on the BL, or only inside one box (TEL / FAX in the
   * shipper box). Found wording is a conflict; a box the BL doesn't have needs a person.
   */
  private checkForbidden(rules: ForbiddenPhrase[], blDoc: BlDocument): SiBlCheck[] {
    return rules.map((rule, index) => {
      const field = rule.field ? SI_BL_FIELDS.find(candidate => candidate.id === rule.field) : undefined;
      const where = field ? `ในช่อง ${field.label}` : "ใน BL";
      const base = { id: `forbidden-${index}`, label: "ข้อความที่ BL ห้ามมี", expected: `ห้ามมี "${rule.phrase}" ${where}`, expectedFrom: PROFILE_RULE };
      const box = field ? this.blReader.field(blDoc, field) : null;
      if (field && !box?.run.text.trim()) {
        return SiBlComparerService.check({ ...base, actual: "", status: "review",
          note: `หาช่อง ${field.label} ใน BL ไม่พบ จึงตรวจกฎนี้ไม่ได้ โปรดตรวจด้วยคน` }, 1, { si: [], bl: box?.emptyBox ? [box.emptyBox] : [] });
      }
      const found = box ? BlFieldExtractorService.findPhraseIn([box.run], rule.phrase) : this.blReader.findPhrase(blDoc, rule.phrase);
      return SiBlComparerService.check({ ...base, actual: found ? (box?.run.text.trim() ?? found.run.text) : "",
        status: found ? "conflict" : "matched",
        note: found ? `พบ "${rule.phrase}" ${where} ซึ่งกำหนดว่าห้ามมี โปรดให้สายเรือลบออก` : undefined },
      1, { si: [], bl: found?.located ?? [] }, found && box ? { si: [], bl: box.located } : undefined);
    });
  }

  /**
   * Typos in wording no reference can confirm (marks printed as a picture on the SI, free days):
   * a BL word one keystroke from a known shipping word, found nowhere in the reference. Lines another
   * check already reports (a required wording written wrong) are left to that check.
   */
  private checkSpelling(blDoc: BlDocument, referenceText: string, reported: Set<LayoutItem>, added: string[]): SiBlCheck[] {
    // The form's own printed sentences, mostly in small letters ("See clause 22 on reverse of this bill of Landing.",
    // RCL), are the carrier's stationery, not what it typed for this shipment: nothing there is the carrier's to fix.
    const formText = (segment: Segment) => (segment.text.match(/[a-z]/g) ?? []).length > (segment.text.match(/[A-Z]/g) ?? []).length;
    const lines = blDoc.segments.filter(segment => !blDoc.headings.has(segment) && !formText(segment) &&
      !segment.run.spans.some(span => reported.has(span.item)));
    // Words as printed: pieces drawn touching are one word ("CN.IMPOR" + "T@MAERSK.COM" on MAERSK), and
    // e-mail addresses and links are not words.
    const printed = (segment: Segment) => ExactTextService.layout(segment.run).text.replace(/\S*(?:@|:\/\/|www\.)\S*/gi, " ");
    const suspects = BlSpelling.suspects(lines.flatMap(segment => BlSpelling.words(printed(segment))), referenceText, added);
    return suspects.map(({ word, suggestion, inReference }, index) => {
      const found = lines.map(segment => BlFieldExtractorService.findPhraseIn([segment.run], word, true)).find(Boolean);
      // On a scan the misspelling is more often OCR's (JOADING, CARZIER on KMTC, YY.163) than the carrier's;
      // one the SI has too (SHENGHAI, ONE YY.221) was copied from it, and someone must say which is right.
      const ocr = found ? SiBlComparerService.isOcr(found.run) : false;
      return SiBlComparerService.check({ id: `spelling-${index}`, label: "คำที่น่าจะสะกดผิด", expected: suggestion,
        expectedFrom: inReference ? "คำศัพท์ของระบบ (SI ก็สะกดแบบเดียวกับ BL)" : "คำศัพท์ของระบบ (ไม่มีใน SI ให้เทียบ)", actual: word,
        status: ocr || inReference ? "review" : "conflict",
        diff: [{ kind: "missing", text: suggestion }, { kind: "extra", text: word }],
        note: SiBlComparerService.joinNotes(`BL เขียน ${word} น่าจะเป็น ${suggestion} โปรดตรวจและให้สายเรือแก้ · ถ้า ${word} ถูกแล้ว เพิ่มคำนี้ในคำศัพท์ ระบบจะไม่แจ้งอีก`,
          inReference ? "SI ก็เขียนแบบนี้ อาจเป็นที่ SI สะกดผิด โปรดยืนยันกับลูกค้า" : undefined,
          ocr ? "BL นี้เป็นเอกสารสแกน คำนี้อาจเป็นเพราะ OCR อ่านผิด โปรดดูของจริงก่อนแจ้งสายเรือ" : undefined) }, 1, { si: [], bl: found?.located ?? [] });
    });
  }

  /** A misspelt word another check already shows as differing (SONGKHLLA in a shipper that must match the SI). */
  private static shownElsewhere(word: string, checks: SiBlCheck[]): boolean {
    return checks.some(check => !check.id.startsWith("spelling-") && check.status !== "matched" &&
      (check.diff ?? []).some(part => part.kind === "extra" && BlSpelling.words(part.text).includes(word)));
  }

  /** "NAME@COMPANY.COM": an address whose domain has a dot after the "@". */
  private static readonly EMAIL = /[A-Z0-9._%+-]+@([A-Z0-9-]+(?:\.[A-Z0-9-]+)*)/gi;

  /**
   * E-mail addresses whose domain stops short ("NAME@SAMPLE-COMPANY" without ".COM", RCL): the
   * SI may have the same slip, so no reference can catch it. An address wrapped onto the next line
   * ("…@SAMPLE-" / "COMPANY.COM") is read whole first.
   */
  private checkEmails(blDoc: BlDocument, referenceText: string): SiBlCheck[] {
    const segments = blDoc.segments.filter(segment => !blDoc.headings.has(segment));
    const below = (segment: Segment) => segments.find(other => other.page === segment.page && other.y > segment.y &&
      other.y - segment.bottom < (segment.bottom - segment.y) * 1.5 && other.x <= segment.right && other.right >= segment.x);
    const reference = referenceText.toUpperCase();
    const found: { address: string; segment: Segment }[] = [];
    for (const segment of segments) {
      for (const match of segment.text.matchAll(SiBlComparerService.EMAIL)) {
        const domain = match[1];
        if (domain.includes(".")) continue;
        // At the end of a line it may be wrapped: the next line carries the rest ("COMPANY.COM", ".COM").
        const endsLine = match.index! + match[0].length >= segment.text.trimEnd().length;
        const next = endsLine ? below(segment)?.text.trim().split(/\s+/)[0] ?? "" : "";
        if (next && !next.includes("@") && /^\.?[A-Z0-9-]*\.[A-Z]{2,}/i.test(next)) continue;
        // On a scan OCR may read the dot as a speck of its own, leaving "NAME@COMPANY COM": the ending
        // printed right after the address is still its domain.
        const after = segment.text.slice(match.index! + match[0].length);
        if (SiBlComparerService.isOcr(segment.run) && /^\s?\.?\s?(?:COM|NET|ORG|CO|GOV|EDU)(?:\.[A-Z]{2})?\b/i.test(after)) continue;
        if (!found.some(entry => entry.address === match[0])) found.push({ address: match[0], segment });
      }
    }
    return found.map(({ address, segment }, index) => {
      const ocr = SiBlComparerService.isOcr(segment.run);
      const sameOnSi = reference.includes(address.toUpperCase());
      return SiBlComparerService.check({ id: `email-${index}`, label: "อีเมลไม่ครบ", expected: `${address}.???`,
        expectedFrom: "รูปแบบอีเมล (ต้องมีโดเมนเต็ม เช่น .COM)", actual: address, status: ocr ? "review" : "conflict",
        note: SiBlComparerService.joinNotes(`อีเมล ${address} ไม่มีโดเมนเต็ม (เช่น .COM / .CO.TH) โปรดให้สายเรือแก้`,
          sameOnSi ? "SI ก็เขียนแบบนี้ โปรดยืนยันอีเมลที่ถูกกับลูกค้า" : undefined,
          ocr ? "BL นี้เป็นเอกสารสแกน OCR อาจอ่านตกไป โปรดดูของจริง" : undefined) },
      segment.page, { si: [], bl: DocLayoutService.locateAll(segment.run) });
    });
  }

  /**
   * Numbers in one party box sharing their exchange but not their area code, one being the other's cut short
   * (OOCL: "TEL : 0111-2222 3333" then "FAX : 11-2222 4444", the FAX's "01" lost). The SI may carry the
   * same slip, so a person confirms.
   */
  private checkPhoneCodes(blDoc: BlDocument, referenceText: string): SiBlCheck[] {
    const reference = referenceText.toUpperCase().replace(/\s+/g, " ");
    return ["shipper", "consignee", "notify"].flatMap(id => {
      const value = this.blField(blDoc, SI_BL_FIELDS.find(field => field.id === id)!);
      if (!value) return [];
      const numbers = [...value.run.text.matchAll(/\b(TEL|FAX|PHONE|MOBILE)\b\s*[.:]?\s*((?:\+?\(?\d+\)?[-\s]?){2,})/gi)]
        .flatMap(match => {
          const [area, exchange] = match[2].match(/\d+/g) ?? [];
          return area && exchange ? [{ kind: match[1].toUpperCase(), text: match[2].trim(), area, exchange }] : [];
        });
      const short = numbers.flatMap(number => numbers.filter(other => other !== number &&
        other.exchange === number.exchange && other.area !== number.area &&
        number.area.endsWith(other.area)).map(other => ({ full: number, cut: other })));
      return short.slice(0, 1).map(({ full, cut }) => {
        const fixed = cut.text.replace(cut.area, full.area);
        const sameOnSi = reference.includes(cut.text.toUpperCase().replace(/\s+/g, " "));
        return SiBlComparerService.check({ id: `phoneCode-${id}`, label: "รหัสพื้นที่เบอร์โทร/แฟกซ์ไม่ครบ",
          expected: `${cut.kind} ${fixed}`, expectedFrom: `${full.kind} ${full.text} ในช่องเดียวกัน`, actual: `${cut.kind} ${cut.text}`,
          status: "review", note: SiBlComparerService.joinNotes(
            `${cut.kind} ${cut.text} ขึ้นต้นด้วย ${cut.area} แต่ ${full.kind} ${full.text} ในช่องเดียวกันใช้ ${full.area} ` +
            `รหัสพื้นที่น่าจะหายไป (ควรเป็น ${fixed}) โปรดตรวจ`,
            sameOnSi ? "SI ก็เขียนแบบนี้ โปรดยืนยันเบอร์ที่ถูกกับลูกค้า" : undefined) },
        value.page, { si: [], bl: value.located });
      });
    });
  }

  /** The cargo particulars of a BL as one text, column by column (same order for two drafts of one form). */
  private goodsText(doc: BlDocument): TextRun {
    const blocks = this.blReader.goodsBlocks(doc).sort((a, b) => a[0].page - b[0].page ||
      Math.round(a[0].x * 20) - Math.round(b[0].x * 20) || a[0].y - b[0].y);
    return DocLayoutService.joinRuns(blocks.flatMap(block => block.map(segment => segment.run)));
  }

  /** BL against BL: the whole particulars area, word by word, so every added, dropped or changed word shows. */
  private checkGoodsBetweenBls(refDoc: BlDocument, blDoc: BlDocument): SiBlCheck {
    const ref = this.goodsText(refDoc);
    const bl = this.goodsText(blDoc);
    const ops = SiBlValueService.diff(SiBlValueService.tokens(ref.text), SiBlValueService.tokens(bl.text));
    const { status, ocrDoubt } = SiBlComparerService.diffStatus(ops, SiBlComparerService.isOcr(bl));
    return SiBlComparerService.check({ id: "goods", label: "Marks & description (particulars)", expected: ref.text, actual: bl.text,
      status, diff: status === "matched" ? undefined : SiBlValueService.parts(ops, ref.text, bl.text),
      note: SiBlComparerService.joinNotes(SiBlComparerService.wordsNote(ops, ref.text, bl.text, " BL ต้นฉบับ"),
        ocrDoubt ? SiBlComparerService.OCR_NOTE : undefined) }, 1,
    status === "matched" ? { si: [], bl: [] } : SiBlComparerService.diffEvidence(ops, ref, bl));
  }

  /** The profile check a result belongs to ("blank-2" comes from "blankFields"). */
  private static checkIdOf(resultId: string): string {
    return resultId.startsWith("blank-") ? "blankFields" : resultId.startsWith("spelling-") ? "spelling" :
      resultId.startsWith("email-") ? "email" : resultId.startsWith("phoneCode-") ? "phoneCode" : resultId;
  }

  private static readonly STATUS_WORDS: Record<SiBlStatus, string> = {
    matched: "ตรงกัน", conflict: "ไม่ตรงกัน", missing: "ไม่พบใน BL", review: "ไม่แน่ใจ",
  };

  /** A check this customer has a person decide: what the system saw stays, the verdict becomes "check by eye". */
  private static manual(check: SiBlCheck): SiBlCheck {
    return { ...check, status: "review", manual: true,
      note: SiBlComparerService.joinNotes(`กำหนดให้ตรวจด้วยคน · ระบบเห็นว่า: ${SiBlComparerService.STATUS_WORDS[check.status]}`, check.note) };
  }

  /**
   * SI headings with no BL field of their own (BRANCH REF, REMARKS): the value under the heading
   * must be on the BL ("present"), or both places are shown for a person to judge ("manual").
   */
  private checkHeadingRules(rules: HeadingRule[], siDoc: SiDocument, blDoc: BlDocument): SiBlCheck[] {
    const headings = this.siReader.headings(siDoc);
    return rules.map((rule, index) => {
      const id = `heading-${index}`;
      const label = `${rule.title} (หัวข้อจาก SI)`;
      const heading = headings.find(candidate => DocLayoutService.normalize(candidate.title) === DocLayoutService.normalize(rule.title));
      const value = heading?.value;
      if (!value?.run.text.trim()) {
        return SiBlComparerService.check({ id, label, expected: rule.title, actual: "", status: "review",
          note: heading ? "หัวข้อนี้ใน SI ไม่มีค่า โปรดตรวจด้วยคน" : "ไม่พบหัวข้อนี้ใน SI ฉบับนี้ โปรดตรวจด้วยคน" },
        heading?.label.page ?? 1, { si: heading ? DocLayoutService.locateAll(heading.label.run) : [], bl: [] });
      }
      const present = this.checkPresent(id, label, value, blDoc);
      return rule.method === "manual" ? { ...SiBlComparerService.manual(present), note: SiBlComparerService.joinNotes(
        "กำหนดให้ตรวจด้วยคน", present.status === "matched" ? "ระบบพบค่านี้ใน BL ตามที่ไฮไลต์" : "ระบบหาค่านี้ใน BL ไม่พบ") } : present;
    });
  }

  /** The reference's total packages and gross weight, for the container lines to add up to. */
  private referenceTotals(ref: Reference, refPages: OcrPageModel[]): ReferenceTotals {
    const total = (id: string) => {
      const value = ref.field(SI_BL_FIELDS.find(field => field.id === id)!);
      const number = value ? SiBlValueService.number(value.run.text) : null;
      return value && number !== null ? { value: number, located: value.located } : null;
    };
    const net = total("net");
    const quantity = BlConsistencyService.tonnesIn(refPages.map(page => DocLayoutService.run(DocLayoutService.items(page))), true);
    return { name: ref.name.trim(), packages: total("packages"), gross: total("gross"),
      tonnes: [...quantity, ...(net ? [{ value: net.value / 1000, from: `NET ${net.value.toLocaleString("en-US")} KGS ใน${ref.name}`,
        fromReference: true, located: net.located }] : [])] };
  }

  /** The BL checked against itself (vessel named the same everywhere, containers adding up); no SI needed. */
  private checkBlConsistency(blDoc: BlDocument, reference?: ReferenceTotals): SiBlCheck[] {
    const containers = this.consistency.containers(blDoc);
    return [
      ...this.consistency.checkVessel(blDoc),
      ...this.consistency.checkContainerNumbers(blDoc, containers),
      ...this.consistency.checkContainerTotals(blDoc, containers, reference),
      ...this.consistency.checkMeasurement(blDoc, containers, reference),
    ];
  }

  static readonly UNKNOWN_FORM_NOTE = "ฟอร์ม BL นี้ระบบยังไม่รู้จัก อาจอ่านค่าผิดช่อง โปรดตรวจด้วยคน (ผู้ดูแลระบบสอนแม่แบบสายเรือนี้ได้ที่หน้า \"แม่แบบสายเรือ\")";

  static readonly SCAN_NOTE = "BL นี้เป็นไฟล์สแกน ค่าที่อ่านได้มาจาก OCR ซึ่งอ่านผิดหรืออ่านไม่ออกได้ (เช่น ตัวหนังสือที่มีขีดเส้นใต้หรืออยู่ในกรอบจุด) โปรดดูช่องนี้บน BL";

  /**
   * A field difference that may be a misread goes to a person instead of a red flag: a wrong red flag
   * costs more trust than a check. On a scan an empty box may be OCR's (an underlined or dotted-box value
   * is dropped), whatever the form; on a known form a value read there is still compared as usual. On a
   * form the reader has not been tested on, every difference on a scan, and one that looks like a misread
   * elsewhere (another box's title in the value, a value far longer than the SI's, several figures in one
   * figure box), may be the wrong box.
   */
  private static doubtfulCheck(check: SiBlCheck, known: boolean, scanned: boolean): SiBlCheck {
    const field = SI_BL_FIELDS.find(candidate => candidate.id === check.id);
    if (!field) return check;
    const toPerson = (note: string): SiBlCheck => ({ ...check, status: "review", note: SiBlComparerService.joinNotes(check.note, note) });
    if (scanned && check.status === "missing" && !check.actual.trim()) return toPerson(SiBlComparerService.SCAN_NOTE);
    if (check.status !== "conflict" || !check.actual) return check;
    if (known) return check;
    if (scanned) return toPerson(SiBlComparerService.UNKNOWN_FORM_NOTE);
    const length = (text: string) => DocLayoutService.normalize(text).length;
    const figures = check.actual.match(/\d[\d,]*(?:\.\d+)?/g)?.length ?? 0;
    const doubtful = BlFieldExtractorService.mentionsHeading(check.actual) ||
      length(check.actual) > Math.max(40, length(check.expected) * 2) ||
      ((field.kind === "number" || field.kind === "count") && figures > 1);
    return doubtful ? toPerson(SiBlComparerService.UNKNOWN_FORM_NOTE) : check;
  }

  /**
   * Runs every check, always. `profile` only adds the rules ticked for this comparison: required and
   * forbidden BL wording, a checklist, extra SI headings, and a stricter or manual way for some checks.
   * SI templates change from order to order even for one customer, so nothing here depends on one.
   * The reference (left) document may be an SI or another BL, e.g. a confirmed BL against a new
   * draft; a BL reference is read box by box like the BL it is compared with.
   */
  /**
   * A comparison by the carrier template an admin taught: each covered region is read on the SI and the BL
   * and checked by its own rules. Fields no region covers are not compared. The checks of the whole BL that
   * are not one box stay from the full comparison (`base`): the on-board line, blank goods headings, CBM, free time, container
   * totals, spelling, e-mails, phone codes, the checklist and wording the BL must or must not carry.
   */
  private compareByTemplate(si: OcrPageModel[], siDoc: SiDocument, blDoc: BlDocument, template: TaughtBlForm, base: SiBlResult): SiBlResult {
    const regions = template.regions ?? [];
    const siDiffers = !BlForms.siLooksLikeSample(si, template);
    // Boxes read values only: the label in front of a value on an SI line, and the BL's printed headings, are left out.
    // A side's continuation boxes (a description carried to the next page) are read after its first box, as one value.
    // Only what the admin drew is compared: a "**" at the end of a box is not followed elsewhere. Text that
    // carries on outside the box is taught as a box of its own (another region, or a continuation box).
    const regionChecks = regions.flatMap(region => {
      const siRead = TemplateRules.siDefault(region, TemplateBoxes.readAll(TemplateBoxes.sideBoxes(region, "si"), siDoc.segments, siDoc.labels,
        segment => this.siReader.valueOf(siDoc, segment)));
      const readBl = (overflow?: (segment: Segment) => boolean) => TemplateBoxes.readAll(TemplateBoxes.sideBoxes(region, "bl"), blDoc.segments, [...blDoc.headings],
        segment => blDoc.headings.has(segment) ? null : segment.run, BlFieldExtractorService.isPrintedTitle, overflow);
      const blRead = readBl();
      const reading = { si: siRead?.value ?? null, bl: blRead?.value ?? null, siBox: siRead?.box, blBox: blRead?.box };
      const checks = TemplateRules.checks(region, reading, siDiffers);
      return checks.map(check => this.retryRegionCheck(check, region, reading, siDiffers, base,
        () => {
          // Read on only over lines that are the SI's text: most of their words are among the SI box's.
          const siWords = SiBlValueService.tokens(reading.si?.run.text ?? "").map(token => token.key);
          const longer = readBl(segment => {
            const words = SiBlValueService.tokens(segment.text).map(token => token.key);
            return words.length > 0 && SiBlValueService.coverage(words, siWords) >= 0.5;
          });
          return { ...reading, bl: longer?.value ?? null, blBox: longer?.box };
        }));
    });
    // Only the boxes the admin drew are compared: a field with no region is not read at all (the template
    // strip says "ช่องอื่นไม่ได้ตรวจ").
    const kept = base.checks.filter(check => !BOX_FIELD_IDS.has(check.id));
    return { ...base, checks: [...regionChecks, ...kept],
      blForm: { ...base.blForm ?? BlForms.carrier([]), template: { regions: regions.length, siDiffers } } };
  }

  /**
   * A second look at a region check that did not pass, for a draft laid out a little differently from the
   * sample the template was drawn on. Only rules comparing the SI's text with the BL's are retried (a rule
   * on what the BL box must or must not hold, or that it is empty, keeps its verdict):
   * 1. the BL box read on to the end of its paragraph (text pushed below the box by extra lines);
   * 2. when the BL box is empty or holds mostly words that are not the SI's (it sits on the wrong place in this file) and
   *    the reader's own comparison of the same field matched, that comparison.
   * A real difference still flags: neither applies unless the text then matches.
   */
  private retryRegionCheck(check: SiBlCheck, region: TemplateRegion, reading: RegionReading, siDiffers: boolean,
    base: SiBlResult, overflowReading: () => RegionReading): SiBlCheck {
    if (check.status === "matched") return check;
    const rule = region.rules[Number(check.id.split(":").pop())];
    if (!rule || !SiBlComparerService.TEXT_RULES.has(rule.kind)) return check;
    const index = region.rules.indexOf(rule);
    const longer = TemplateRules.checks(region, overflowReading(), siDiffers)
      .find(retried => retried.id === check.id && retried.actual !== check.actual);
    if (longer?.status === "matched") return { ...longer, note: `${longer.note} · ข้อความล้นกรอบแม่แบบ อ่านต่อจนจบย่อหน้า` };
    const field = TemplateRules.fieldOf(region.label);
    const own = field ? base.checks.find(candidate => candidate.id === field && candidate.status === "matched") : undefined;
    const siWords = SiBlValueService.tokens(reading.si?.run.text ?? "").map(token => token.key);
    const blWords = SiBlValueService.tokens(reading.bl?.run.text ?? "").map(token => token.key);
    // On the wrong place: empty, or most of what it read is not the SI's. A box that read the start of the SI's
    // text and stops short (at a "**", say) is in place: what it lacks is a difference, not a misplaced box.
    const misplaced = !blWords.length || SiBlValueService.coverage(blWords, siWords) < 0.5;
    if (!own || !misplaced) return check;
    return { ...own, id: `tpl:${region.id}:${index}`, label: check.label,
      note: ["กรอบแม่แบบไม่ตรงกับไฟล์นี้ ใช้การอ่านปกติ", own.note].filter(Boolean).join(" · ") };
  }

  /** The region rules that compare the SI's text with the BL's, which a box drawn a little off can fail. */
  private static readonly TEXT_RULES = new Set<RegionRuleKind>(["same", "contains", "vessel", "number", "date"]);

  /** `useTemplate` false: the reader's own comparison, as for a carrier without a template (see compareByTemplate). */
  /**
   * Two answers only, as the reviewers work: a check either matches, or goes to "ต้องแก้". A check the
   * readers could not settle on their own (a scanned BL's letters, a box set to be looked at by a person, a
   * value the template's SI box did not hold) is a difference to look at, so it is listed with the conflicts,
   * its note saying why.
   */
  compare(si: OcrPageModel[], bl: OcrPageModel[], profile?: CompareProfile, useTemplate = true): SiBlResult {
    const result = this.compareAll(si, bl, profile, useTemplate);
    // The on-board date is the day the cargo was laden, which the carrier knows and the SI only asks for: it is
    // not compared with the SI. That the BL shows a date is checked with the on-board line (onboardNotation).
    return { ...result, checks: result.checks.filter(check => check.id !== "onboard")
      .map(check => check.status === "review" ? { ...check, status: "conflict" } : check) };
  }

  private compareAll(si: OcrPageModel[], bl: OcrPageModel[], profile?: CompareProfile, useTemplate = true): SiBlResult {
    this.writing = { exact: { ignoreCase: Boolean(profile?.ignoreCase), ignorePunctuationSpace: Boolean(profile?.ignorePunctuationSpace) },
      ignoreThousands: Boolean(profile?.ignoreThousands), spellingWords: profile?.spellingWords ?? [] };
    const taught = useTemplate ? BlForms.taught(bl, profile?.blForms ?? []) : undefined;
    // The full comparison a template's regions take their fields from: on copies, read before the readers below
    // annotate these pages.
    const base = taught?.regions?.length && !BlFieldExtractorService.looksLikeBl(si)
      ? this.compare(structuredClone(si), structuredClone(bl), profile, false) : null;
    const blDoc = this.blReader.read(bl, profile?.blForms);
    const blForm = BlForms.carrier(bl, profile?.blForms);
    // Read by OCR: no page of the BL has a text layer.
    const scanned = bl.every(page => !(page.textItems ?? []).some(item => item.fontName));
    const referenceIsBl = BlFieldExtractorService.looksLikeBl(si);
    const siDoc = referenceIsBl ? null : this.siReader.read(si);
    if (base && siDoc && taught) return this.compareByTemplate(si, siDoc, blDoc, taught, base);
    const refDoc = referenceIsBl ? this.blReader.read(si, profile?.blForms) : null;
    const siGoods = siDoc ? this.siReader.goods(si, siDoc) : [];
    const siContinuation = ContinuationService.siBlocks(siGoods);
    const continued = new Set(siContinuation.flatMap(block => block.lines));
    // The description without the lines that continue a party box: those are compared with the box.
    const goodsSections = siGoods.map(section => {
      if (!section.lines.some(line => continued.has(line))) return section;
      const lines = section.lines.filter(line => !continued.has(line));
      return { ...section, lines, run: DocLayoutService.joinRuns(lines) };
    });
    const ref: Reference = refDoc ? {
      name: " BL ต้นฉบับ", isSi: false,
      field: field => {
        const value = this.blField(refDoc, { ...field, bl: { ...field.bl, searchSiValue: false } });
        return value?.run.text.trim() ? value : null;
      },
    } : { name: " SI", isSi: true, unclaimed: this.unclaimedContinuation(siDoc!, siContinuation), field: field => {
      // A party box ending in "*" carries on in the description ("*TAX ID:… EMAIL:…").
      const value = this.siReader.field(siDoc!, field);
      // Without such lines in the description, lines with the same stars elsewhere (under REMARKS) continue it.
      return value && field.kind === "text" ? ContinuationService.extend(value, marker => {
        const lines = ContinuationService.siLines(siContinuation, marker);
        return lines.length ? lines : ContinuationService.siSegmentBlocks(siDoc!.segments)
          .filter(block => block.marker === marker).flatMap(block => block.lines);
      }) : value;
    } };
    const method = (id: string): CheckMethod => profile?.methods?.[id] ?? "auto";
    const phrases = this.checkPhrases(profile?.requiredPhrases ?? [], blDoc);
    const checklist = this.checkChecklist(profile?.checklist ?? [], blDoc);
    const accountedItems = new Set<LayoutItem>([...phrases.items, ...checklist.items]);
    const net = this.blReader.field(blDoc, SI_BL_FIELDS.find(field => field.id === "net")!);
    const onBoard = this.blReader.shippedOnBoard(blDoc);
    for (const run of [net?.run, onBoard?.vessel.run, onBoard?.port?.run]) run?.spans.forEach(span => accountedItems.add(span.item));
    // A party box continued in the goods area ("NP>" then the rest of the notify party): those lines are the party's, not goods.
    for (const id of ["consignee", "notify"]) {
      this.blField(blDoc, SI_BL_FIELDS.find(field => field.id === id)!)?.run.spans.forEach(span => accountedItems.add(span.item));
    }
    // A line holding any part another check used ("NET WEIGHT : 201,600.00 KGS" holds the net value).
    // A bare section title the carrier prints over the marks ("SHIPPING MARKS:", "MARKS & NOS.") is not goods,
    // nor the carrier's container summary over the goods (ONE: "10X20' GP CONTAINERS :-").
    const accounted = (segment: Segment) => ContinuationService.isContinuation(segment.text) ||
      /^\s*(?:SHIPPING\s+)?MARKS?(?:\s*(?:&|AND)\s*(?:NOS?|NUMBERS?)\.?)?\s*:?\s*$/i.test(segment.text) ||
      CONTAINER_SUMMARY.test(segment.text) ||
      segment.run.spans.some(span => accountedItems.has(span.item));
    const goods = refDoc ? [this.checkGoodsBetweenBls(refDoc, blDoc)] :
      this.checkGoods(goodsSections, blDoc, id => method(id) === "exact", accounted);
    const checks = [
      ...SI_BL_FIELDS.flatMap(field => this.checkField(field, ref, blDoc, method(field.id))),
      ...this.checkOnboardNotation(ref, blDoc),
      ...(siDoc ? this.checkFreeTime(si, bl) : []),
      ...(siDoc && profile?.weightWording ? this.checkWeightWording(si, blDoc, this.referenceTotals(ref, si).tonnes) : []),
      ...goods,
      ...(refDoc ? [] : this.checkMarksLabel(goodsSections, blDoc)),
      ...this.checkBlankFields(blDoc),
      ...this.checkBlConsistency(blDoc, this.referenceTotals(ref, si)),
      ...phrases.checks,
      ...checklist.checks,
      ...this.checkForbidden(profile?.forbiddenPhrases ?? [], blDoc),
      ...this.checkSpelling(blDoc, si.map(page => page.text).join("\n"), new Set(phrases.items), profile?.spellingWords ?? []),
      ...this.checkEmails(blDoc, si.map(page => page.text).join("\n")),
      ...this.checkPhoneCodes(blDoc, si.map(page => page.text).join("\n")),
      ...(siDoc ? this.checkHeadingRules(profile?.headingRules ?? [], siDoc, blDoc) : []),
    ].filter((check, _, all) => !check.id.startsWith("spelling-") || !SiBlComparerService.shownElsewhere(check.actual, all))
      .map(check => SiBlComparerService.doubtfulCheck(check, blForm.known, scanned))
      .filter(check => method(SiBlComparerService.checkIdOf(check.id)) !== "off")
      .map(check => method(SiBlComparerService.checkIdOf(check.id)) === "manual" ? SiBlComparerService.manual(check) : check);
    const reference = refDoc ? this.blReader.headings(refDoc) : this.siReader.headings(siDoc!).map(heading => ({
      page: heading.label.page, title: heading.title, value: heading.value?.run.text.trim() ?? "", fieldId: heading.fieldId,
    }));
    return { checks, blForm, siPages: si.length, blPages: bl.length, referenceKind: referenceIsBl ? "BL" : "SI",
      headings: { reference, bl: this.blReader.headings(blDoc) } };
  }
}
