import type { ChecklistItem, CheckMethod, CompareProfile, ForbiddenPhrase, HeadingRule } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SiBlCheck, SiBlDiffPart, SiBlResult, SiBlStatus } from "@/core/models/compare/siBl.model";
import type { BlFieldValue, FieldValue, LayoutItem, Located, Segment, SiBlFieldDef, TextRun } from "@/core/models/compare/siBlField.model";
import { BlConsistencyService, type ReferenceTotals } from "./blConsistency.service";
import { BlSpelling } from "./blSpelling";
import { BlFieldExtractorService, type BlDocument } from "./blFieldExtractor.service";
import { BlForms } from "./blForms";
import { ContinuationService } from "./continuation.service";
import { PhrasePattern } from "./phrasePattern";
import { DocLayoutService } from "./docLayout.service";
import { ExactTextService } from "./exactText.service";
import { SI_BL_FIELDS } from "./siBlFields";
import { SiFieldExtractorService, type SiDocument, type SiGoodsSection } from "./siFieldExtractor.service";
import { SiBlValueService, type DiffOp } from "./siBlValue.service";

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

export class SiBlComparerService {
  private readonly siReader = new SiFieldExtractorService();
  private readonly blReader = new BlFieldExtractorService();
  private readonly consistency = new BlConsistencyService();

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
    ref: string): SiBlCheck {
    const result = ExactTextService.compare(si.run, bl.run);
    if (result.status === "matched") return SiBlComparerService.check({ ...base, status: "matched" }, si.page, { si: si.located, bl: bl.located });
    const ocr = SiBlComparerService.isOcr(bl.run);
    return SiBlComparerService.check({ ...base, status: ocr ? "review" : result.status, diff: result.parts,
      note: SiBlComparerService.joinNotes(SiBlComparerService.exactNote(result.missing, result.extra, ref),
        ocr ? SiBlComparerService.OCR_NOTE : undefined) }, si.page,
    { si: result.si, bl: result.bl }, { si: si.located, bl: bl.located });
  }

  private static exactNote(missing: string[], extra: string[], ref: string): string | undefined {
    return SiBlComparerService.joinNotes("ต้องตรงทุกตัวอักษร (ไม่สนการตัดบรรทัด)",
      missing.length ? `ใน${ref}เขียนว่า: ${missing.join(" · ")}` : undefined,
      extra.length ? `ใน BL ที่ตรวจเขียนว่า: ${extra.join(" · ")}` : undefined);
  }

  private compareField(field: SiBlFieldDef, si: FieldValue, bl: BlFieldValue, ref: string, method: CheckMethod = "auto"): SiBlCheck {
    const expected = si.run.text.trim();
    const actual = bl.run.text.trim();
    const base = { id: field.id, label: field.label, expected, actual };
    if (!actual) {
      return SiBlComparerService.check({ ...base, status: "missing", note: "พบช่องนี้ใน BL แต่ไม่มีข้อความ" }, si.page,
        { si: si.located, bl: bl.emptyBox ? [bl.emptyBox] : [] });
    }
    if (method === "exact") return SiBlComparerService.exactCheck(base, si, bl, ref);
    if (method === "numberExact") {
      const siWritten = SiBlValueService.numberText(si.run.text);
      const blWritten = SiBlValueService.numberText(bl.run.text);
      const same = siWritten !== null && siWritten === blWritten;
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
      return !valueBeside && (!next || heading.test(next.text.trim()));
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
    // The notation is built from these two SI values, so they are what the SI side marks.
    const siLocated = [...siVessel.located, ...siPort.located];
    const found = this.blReader.shippedOnBoard(blDoc);
    if (!found) {
      return siAsks ? [SiBlComparerService.check({ id, label, expected, expectedFrom, actual: "", status: "missing",
        note: "ไม่พบข้อความ SHIPPED ON BOARD BY ... AT ... ใน BL (SI ขอให้ BL แสดงวันที่ ON BOARD)" }, siVessel.page, { si: siLocated, bl: [] })] : [];
    }
    const ocr = SiBlComparerService.isOcr(found.vessel.run);
    const siVesselKey = SiBlValueService.vessel(siVessel.run.text) ?? "";
    const blVesselKey = SiBlValueService.vessel(found.vessel.run.text) ?? "";
    const vesselStatus: SiBlStatus = siVesselKey === blVesselKey ? "matched" : "conflict";
    // A notation without "AT <port>" names the vessel only; the port of loading box is checked on its own.
    const port = found.port ? SiBlComparerService.diffStatus(SiBlValueService.diff(SiBlValueService.tokens(siPort.run.text, ["PORT"]),
      SiBlValueService.tokens(found.port.run.text, ["PORT"])), ocr) : { status: "matched" as SiBlStatus, ocrDoubt: false };
    const rank: Record<SiBlStatus, number> = { matched: 0, review: 1, missing: 2, conflict: 3 };
    const status = rank[vesselStatus] >= rank[port.status] ? vesselStatus : port.status;
    return [SiBlComparerService.check({ id, label, expected, expectedFrom, status,
      actual: `SHIPPED ON BOARD BY ${found.vessel.run.text.trim()}${found.port ? ` AT ${found.port.run.text.trim()}` : ""}`,
      note: SiBlComparerService.joinNotes(vesselStatus === "conflict" ? `ชื่อเรือ/เที่ยวเรือไม่ตรงกับ${ref.name}` : undefined,
        port.status === "conflict" ? `ท่าเรือต้นทางไม่ตรงกับ${ref.name}` : undefined,
        port.ocrDoubt ? SiBlComparerService.OCR_NOTE : undefined, found.port ? undefined : "BL ไม่ได้ระบุท่าเรือในข้อความนี้ (ระบุแค่ชื่อเรือ)") },
    siVessel.page, { si: siLocated, bl: [...found.vessel.located, ...(found.port?.located ?? [])] })];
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
    if (!value || field.kind !== "text" || !ContinuationService.marker(value.run.text)) return value;
    const blocks = this.blReader.goodsBlocks(doc);
    const own = new Set(doc.segments.filter(segment => value.run.spans.some(span => segment.run.spans.some(other => other.item === span.item))));
    return ContinuationService.extend(value, marker => {
      const goods = ContinuationService.blLines(blocks, marker);
      return (goods.length ? goods : ContinuationService.boxLines(doc.blocks, marker, own)).map(segment => segment.run);
    });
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
        const exactResult = strict && match.kind === "matched" ? ExactTextService.compare(match.si, match.bl!) : null;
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
        return SiBlComparerService.check({ ...base, actual: run.text.trim(), status: "review",
          note: `ระบบเห็นว่า: ${seen} (เจอคำว่า ${keyword}) · โปรดตรวจว่าถูกต้อง แล้วติ๊ก “ตรวจแล้ว”` }, 1,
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
        return SiBlComparerService.check({ ...base, actual: run.text.trim(), status: "review",
          note: `ระบบเห็นว่า: ${seen} (ในช่อง ${heading.text.trim()}) · โปรดตรวจว่าถูกต้อง แล้วติ๊ก “ตรวจแล้ว”` }, 1,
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
    const lines = blDoc.segments.filter(segment => !blDoc.headings.has(segment) && !segment.run.spans.some(span => reported.has(span.item)));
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
   * E-mail addresses whose domain stops short ("WANGYUXIN@CORRIE-MACCOLL" without ".COM", RCL YY.218): the
   * SI may have the same slip, so no reference can catch it. An address wrapped onto the next line
   * ("…@CORRIE-" / "MACCOLL.COM") is read whole first.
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
        // At the end of a line it may be wrapped: the next line carries the rest ("MACCOLL.COM", ".COM").
        const endsLine = match.index! + match[0].length >= segment.text.trimEnd().length;
        const next = endsLine ? below(segment)?.text.trim().split(/\s+/)[0] ?? "" : "";
        if (next && !next.includes("@") && /^\.?[A-Z0-9-]*\.[A-Z]{2,}/i.test(next)) continue;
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
      resultId.startsWith("email-") ? "email" : resultId;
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
  private referenceTotals(ref: Reference): ReferenceTotals {
    const total = (id: string) => {
      const value = ref.field(SI_BL_FIELDS.find(field => field.id === id)!);
      const number = value ? SiBlValueService.number(value.run.text) : null;
      return value && number !== null ? { value: number, located: value.located } : null;
    };
    return { name: ref.name.trim(), packages: total("packages"), gross: total("gross") };
  }

  /** The BL checked against itself (vessel named the same everywhere, containers adding up); no SI needed. */
  private checkBlConsistency(blDoc: BlDocument, reference?: ReferenceTotals): SiBlCheck[] {
    const containers = this.consistency.containers(blDoc);
    return [
      ...this.consistency.checkVessel(blDoc),
      ...this.consistency.checkContainerNumbers(blDoc, containers),
      ...this.consistency.checkContainerTotals(blDoc, containers, reference),
    ];
  }

  static readonly UNKNOWN_FORM_NOTE = "ฟอร์ม BL นี้ระบบยังไม่รู้จัก อาจอ่านค่าผิดช่อง โปรดตรวจด้วยคน (สอนฟอร์มนี้ได้ที่หน้า \"ฟอร์มสายเรือ\")";

  /**
   * On a BL form the reader has not been tested on, a field difference that looks like a misread
   * (another box's title in the value, a value far longer than the SI's, several figures in one
   * figure box) is sent to a person instead of flagged: a wrong red flag costs more trust than a check.
   */
  private static unknownFormCheck(check: SiBlCheck, scanned: boolean): SiBlCheck {
    const field = SI_BL_FIELDS.find(candidate => candidate.id === check.id);
    if (!field || check.status !== "conflict" || !check.actual) return check;
    const length = (text: string) => DocLayoutService.normalize(text).length;
    const figures = check.actual.match(/\d[\d,]*(?:\.\d+)?/g)?.length ?? 0;
    // A scan of an unknown form (KMTC, YY.163): OCR drops underlined or dotted-box values ("PENANG.MALAYSIA",
    // "203,360.000"), so the box shows a neighbour's text ("A", the CBM figure). Nothing there can be trusted.
    const doubtful = scanned || BlFieldExtractorService.mentionsHeading(check.actual) ||
      length(check.actual) > Math.max(40, length(check.expected) * 2) ||
      ((field.kind === "number" || field.kind === "count") && figures > 1);
    return doubtful ? { ...check, status: "review", note: SiBlComparerService.joinNotes(check.note, SiBlComparerService.UNKNOWN_FORM_NOTE) } : check;
  }

  /**
   * Runs every check, always. `profile` only adds the rules ticked for this comparison: required and
   * forbidden BL wording, a checklist, extra SI headings, and a stricter or manual way for some checks.
   * SI templates change from order to order even for one customer, so nothing here depends on one.
   * The reference (left) document may be an SI or another BL, e.g. a confirmed BL against a new
   * draft; a BL reference is read box by box like the BL it is compared with.
   */
  compare(si: OcrPageModel[], bl: OcrPageModel[], profile?: CompareProfile): SiBlResult {
    const blDoc = this.blReader.read(bl, profile?.blForms);
    const blForm = BlForms.carrier(bl, profile?.blForms);
    // Read by OCR: no page of the BL has a text layer.
    const scanned = bl.every(page => !(page.textItems ?? []).some(item => item.fontName));
    const referenceIsBl = BlFieldExtractorService.looksLikeBl(si);
    const siDoc = referenceIsBl ? null : this.siReader.read(si);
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
      return value && field.kind === "text" ? ContinuationService.extend(value, marker => ContinuationService.siLines(siContinuation, marker)) : value;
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
    const accounted = (segment: Segment) => ContinuationService.isContinuation(segment.text) ||
      segment.run.spans.some(span => accountedItems.has(span.item));
    const goods = refDoc ? [this.checkGoodsBetweenBls(refDoc, blDoc)] :
      this.checkGoods(goodsSections, blDoc, id => method(id) === "exact", accounted);
    const checks = [
      ...SI_BL_FIELDS.flatMap(field => this.checkField(field, ref, blDoc, method(field.id))),
      ...this.checkOnboardNotation(ref, blDoc),
      ...goods,
      ...this.checkBlankFields(blDoc),
      ...this.checkBlConsistency(blDoc, this.referenceTotals(ref)),
      ...phrases.checks,
      ...checklist.checks,
      ...this.checkForbidden(profile?.forbiddenPhrases ?? [], blDoc),
      ...this.checkSpelling(blDoc, si.map(page => page.text).join("\n"), new Set(phrases.items), profile?.spellingWords ?? []),
      ...this.checkEmails(blDoc, si.map(page => page.text).join("\n")),
      ...(siDoc ? this.checkHeadingRules(profile?.headingRules ?? [], siDoc, blDoc) : []),
    ].filter((check, _, all) => !check.id.startsWith("spelling-") || !SiBlComparerService.shownElsewhere(check.actual, all))
      .map(check => blForm.known ? check : SiBlComparerService.unknownFormCheck(check, scanned))
      .filter(check => method(SiBlComparerService.checkIdOf(check.id)) !== "off")
      .map(check => method(SiBlComparerService.checkIdOf(check.id)) === "manual" ? SiBlComparerService.manual(check) : check);
    const reference = refDoc ? this.blReader.headings(refDoc) : this.siReader.headings(siDoc!).map(heading => ({
      page: heading.label.page, title: heading.title, value: heading.value?.run.text.trim() ?? "", fieldId: heading.fieldId,
    }));
    return { checks, blForm, siPages: si.length, blPages: bl.length, referenceKind: referenceIsBl ? "BL" : "SI",
      headings: { reference, bl: this.blReader.headings(blDoc) } };
  }
}
