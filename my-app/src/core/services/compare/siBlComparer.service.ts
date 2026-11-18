import type { CompareProfile } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SiBlCheck, SiBlDiffPart, SiBlResult, SiBlStatus } from "@/core/models/compare/siBl.model";
import type { BlFieldValue, FieldValue, Located, Segment, SiBlFieldDef, TextRun } from "@/core/models/compare/siBlField.model";
import { BlFieldExtractorService, type BlDocument } from "./blFieldExtractor.service";
import { DocLayoutService } from "./docLayout.service";
import { SI_BL_FIELDS } from "./siBlFields";
import { SiFieldExtractorService, type SiGoodsSection } from "./siFieldExtractor.service";
import { SiBlValueService, type DiffOp } from "./siBlValue.service";

type Evidence = { si: Located[]; bl: Located[] };
/** BL goods lines taken together, as one run. */
type GoodsWindow = { block: Segment[]; segments: Segment[]; run: TextRun };
/** How one SI goods line was found on the BL; `segments` are the BL goods lines it used. */
type GoodsLineMatch = { kind: "matched" | "moved" | "changed" | "missing"; si: TextRun; bl?: TextRun; ops?: DiffOp[];
  located: Located[]; segments: Segment[] };
/** The document checked against: its name in notes, and how to read a field from it. */
type Reference = { name: string; field: (field: SiBlFieldDef) => FieldValue | null };

/**
 * Compares an SI against its BL, field by field. Each document is first split
 * into headings and the content under them; the BL is the reference and each
 * SI value is checked against the BL box with the same meaning.
 */
export class SiBlComparerService {
  private readonly siReader = new SiFieldExtractorService();
  private readonly blReader = new BlFieldExtractorService();

  private static check(base: Omit<SiBlCheck, "siPage" | "blPage" | "siRects" | "blRects">, siPage: number,
    evidence: Evidence): SiBlCheck {
    const pages = (located: Located[]) => located.map(entry => entry.page);
    return {
      ...base, siPage: evidence.si[0]?.page ?? siPage, blPage: evidence.bl[0]?.page ?? null,
      siRects: evidence.si.map(entry => entry.rect), blRects: evidence.bl.length ? evidence.bl.map(entry => entry.rect) : undefined,
      siRectPages: pages(evidence.si), blRectPages: evidence.bl.length ? pages(evidence.bl) : undefined,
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
  private static diffStatus(ops: DiffOp[], ocr = false): { status: SiBlStatus; ocrDoubt: boolean } {
    const explained = ocr ? SiBlValueService.ocrLookalikes(ops) : new Set<number>();
    if (ops.some((op, index) => op.op === "missing" && !explained.has(index))) return { status: "conflict", ocrDoubt: false };
    return { status: ops.some(op => op.op !== "same") ? "review" : "matched", ocrDoubt: explained.size > 0 };
  }

  private static joinNotes(...notes: (string | undefined)[]): string | undefined {
    return notes.filter(Boolean).join(" · ") || undefined;
  }

  /** Highlights the differing words when there are any, otherwise the whole value. */
  private static diffEvidence(ops: DiffOp[], si: TextRun, bl: TextRun): Evidence {
    const pick = (side: "si" | "bl", run: TextRun, kind: DiffOp["op"]) => {
      const words = ops.filter(op => op.op === kind).map(op => op[side]!);
      return words.length ? words.flatMap(token => DocLayoutService.locate(run, token.start, token.end)) : DocLayoutService.locateAll(run);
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

  private compareField(field: SiBlFieldDef, si: FieldValue, bl: BlFieldValue, ref: string): SiBlCheck {
    const expected = si.run.text.trim();
    const actual = bl.run.text.trim();
    const base = { id: field.id, label: field.label, expected, actual };
    if (!actual) {
      return SiBlComparerService.check({ ...base, status: "missing", note: "พบช่องนี้ใน BL แต่ไม่มีข้อความ" }, si.page,
        { si: si.located, bl: bl.emptyBox ? [bl.emptyBox] : [] });
    }
    const ocr = SiBlComparerService.isOcr(bl.run);
    const ops = SiBlValueService.diff(SiBlValueService.tokens(si.run.text, field.ignore), SiBlValueService.tokens(bl.run.text, field.ignore));
    const diff = SiBlValueService.parts(ops, si.run.text, bl.run.text);
    if (field.kind === "text") {
      const { status, ocrDoubt } = SiBlComparerService.diffStatus(ops, ocr);
      return SiBlComparerService.check({ ...base, status, diff: status === "matched" ? undefined : diff,
        note: SiBlComparerService.joinNotes(SiBlComparerService.wordsNote(ops, si.run.text, bl.run.text, ref),
          ocrDoubt ? SiBlComparerService.OCR_NOTE : undefined) }, si.page,
      status === "matched" ? { si: si.located, bl: bl.located } : SiBlComparerService.diffEvidence(ops, si.run, bl.run));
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
  private checkBlankFields(blDoc: BlDocument): SiBlCheck[] {
    const heading = /^[A-Z][A-Z0-9 .\/&()'-]{1,40}:$/i;
    const blanks = this.blReader.goodsBlocks(blDoc).flatMap(block => block.filter((segment, index) => {
      if (!heading.test(segment.text.trim())) return false;
      const valueBeside = blDoc.segments.some(other => other !== segment && other.page === segment.page &&
        other.row === segment.row && other.x > segment.right && other.x - segment.right < 0.05);
      const next = block[index + 1];
      return !valueBeside && (!next || heading.test(next.text.trim()));
    }));
    return blanks.map((segment, index) => SiBlComparerService.check({
      id: `blank-${index}`, label: "หัวข้อที่ไม่มีข้อมูลใน BL", expected: `${segment.text.trim()} (ต้องมีข้อมูล)`,
      actual: segment.text.trim(), status: "missing",
      note: `ใน BL หัวข้อ ${segment.text.trim().replace(/:$/, "")} ไม่มีข้อมูลตามหลัง โปรดตรวจว่าต้องใส่ค่าหรือไม่`,
    }, 1, { si: [], bl: DocLayoutService.locateAll(segment.run) }));
  }

  /**
   * "SHIPPED ON BOARD BY <vessel> AT <port>" on the BL must name the SI's vessel and port of
   * loading. Without a profile asking for it, a BL that doesn't carry the notation is fine.
   */
  private checkOnboardNotation(ref: Reference, blDoc: BlDocument, required: boolean): SiBlCheck[] {
    const id = "onboardNotation";
    const label = "Shipped on board notation";
    const field = (fieldId: string) => SI_BL_FIELDS.find(candidate => candidate.id === fieldId)!;
    const siVessel = ref.field(field("vessel"));
    const siPort = ref.field(field("loading"));
    if (!siVessel || !siPort) return [];
    const expected = `SHIPPED ON BOARD BY ${siVessel.run.text.trim()} AT ${siPort.run.text.trim()}`;
    const found = this.blReader.shippedOnBoard(blDoc);
    if (!found) {
      return required ? [SiBlComparerService.check({ id, label, expected, actual: "", status: "missing",
        note: "ไม่พบข้อความ SHIPPED ON BOARD BY ... AT ... ใน BL" }, siVessel.page, { si: [...siVessel.located, ...siPort.located], bl: [] })] : [];
    }
    const ocr = SiBlComparerService.isOcr(found.vessel.run);
    const siVesselKey = SiBlValueService.vessel(siVessel.run.text) ?? "";
    const blVesselKey = SiBlValueService.vessel(found.vessel.run.text) ?? "";
    const vesselStatus: SiBlStatus = siVesselKey === blVesselKey ? "matched" : "conflict";
    const portOps = SiBlValueService.diff(SiBlValueService.tokens(siPort.run.text, ["PORT"]), SiBlValueService.tokens(found.port.run.text, ["PORT"]));
    const port = SiBlComparerService.diffStatus(portOps, ocr);
    const rank: Record<SiBlStatus, number> = { matched: 0, review: 1, missing: 2, conflict: 3 };
    const status = rank[vesselStatus] >= rank[port.status] ? vesselStatus : port.status;
    return [SiBlComparerService.check({ id, label, expected, status,
      actual: `SHIPPED ON BOARD BY ${found.vessel.run.text.trim()} AT ${found.port.run.text.trim()}`,
      note: SiBlComparerService.joinNotes(vesselStatus === "conflict" ? `ชื่อเรือ/เที่ยวเรือไม่ตรงกับ${ref.name}` : undefined,
        port.status === "conflict" ? `ท่าเรือต้นทางไม่ตรงกับ${ref.name}` : undefined,
        port.ocrDoubt ? SiBlComparerService.OCR_NOTE : undefined) },
    siVessel.page, { si: [...siVessel.located, ...siPort.located], bl: [...found.vessel.located, ...found.port.located] })];
  }

  private checkField(field: SiBlFieldDef, ref: Reference, blDoc: BlDocument): SiBlCheck[] {
    const si = ref.field(field);
    if (!si) return [];
    const bl = this.blReader.field(blDoc, field, si.run.text);
    if (bl) return [this.compareField(field, si, bl, ref.name)];
    if (field.optionalOnBl) return [];
    return [SiBlComparerService.check({ id: field.id, label: field.label, expected: si.run.text.trim(), actual: "",
      status: "review", note: "หาช่องนี้ใน BL ไม่พบ (หัวข้ออาจถูกตราประทับทับหรือ OCR อ่านไม่ออก) โปรดตรวจด้วยคน" },
    si.page, { si: si.located, bl: [] })];
  }

  /**
   * BL goods text one SI line may be printed as: each line, and up to three consecutive lines
   * of one paragraph, because the BL wraps the same words at a different width. Single
   * lines come first, so a line printed as is is matched to itself.
   */
  private static goodsWindows(blocks: Segment[][]): GoodsWindow[] {
    return [1, 2, 3].flatMap(size => blocks.flatMap(block => block.slice(0, Math.max(0, block.length - size + 1)).map((_, start) => {
      const segments = block.slice(start, start + size);
      return { block, segments, run: DocLayoutService.joinRuns(segments.map(segment => segment.run)) };
    })));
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

  /** Share of words two texts have in common, in order (1 = same words). */
  private static similarity(a: string[], b: string[]): number {
    return a.length + b.length ? 2 * SiBlValueService.coverage(a, b) * a.length / (a.length + b.length) : 0;
  }

  /**
   * One SI goods line, looked up on its own: printed as is in the BL goods table, else
   * printed somewhere else on the BL (moved to another box), else the closest goods line
   * diffed word by word, else not on the BL at all.
   */
  private matchGoodsLine(line: TextRun, windows: GoodsWindow[], blDoc: BlDocument): GoodsLineMatch {
    // A window that is exactly the line beats one that merely contains it: a lone "STR" line is
    // the "STR" line of the marks, not the "STR" inside "NATURAL RUBBER STR20".
    const keys = SiBlValueService.tokens(line.text).map(token => token.key).join(" ");
    const whole = (window: GoodsWindow) => SiBlValueService.tokens(window.run.text).map(token => token.key).join(" ") === keys;
    for (const window of [...windows.filter(whole), ...windows.filter(window => !whole(window))]) {
      const found = BlFieldExtractorService.findPhraseIn([window.run], line.text);
      if (!found) continue;
      // Only the BL lines the phrase covers are used; the window may reach past it.
      const items = new Set(found.run.spans.map(span => span.item));
      return { kind: "matched", si: line, bl: found.run, located: found.located,
        segments: window.segments.filter(segment => segment.run.spans.some(span => items.has(span.item))) };
    }
    const elsewhere = this.blReader.findPhrase(blDoc, line.text);
    if (elsewhere) return { kind: "moved", si: line, bl: elsewhere.run, located: elsewhere.located, segments: [] };
    const lineKeys = SiBlValueService.tokens(line.text).map(token => token.key);
    const best = windows.map(window => ({ window,
      score: SiBlComparerService.similarity(lineKeys, SiBlValueService.tokens(window.run.text).map(token => token.key)) }))
      .sort((a, b) => b.score - a.score || a.window.segments.length - b.window.segments.length)[0];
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
  private checkGoods(sections: SiGoodsSection[], blDoc: BlDocument): SiBlCheck[] {
    const blocks = this.blReader.goodsBlocks(blDoc);
    const windows = SiBlComparerService.goodsWindows(blocks);
    return sections.map(section => {
      const lines = section.lines.filter(line => SiBlValueService.tokens(line.text).length);
      const ranked = SiBlComparerService.rankWindows(windows, lines);
      const matches = lines.map(line => this.matchGoodsLine(line, ranked, blDoc));
      const used = new Set(matches.flatMap(match => match.segments));
      const extras = blocks.filter(block => block.filter(segment => used.has(segment)).length * 2 >= block.length)
        .flatMap(block => block.filter(segment => !used.has(segment)));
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
      const worsen = (next: SiBlStatus) => { if (rank[next] > rank[status]) status = next; };
      for (const match of matches) {
        if (match.kind === "matched") {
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
          const lineStatus = SiBlComparerService.diffStatus(match.ops!, SiBlComparerService.isOcr(match.bl!));
          worsen(lineStatus.status);
          ocrDoubt ||= lineStatus.ocrDoubt;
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
        ocrDoubt ? SiBlComparerService.OCR_NOTE : undefined);
      const allEvidence = { si: matches.flatMap(match => DocLayoutService.locateAll(match.si)), bl: found.flatMap(match => match.located) };
      return SiBlComparerService.check({ ...base, status, diff: status === "matched" ? undefined : diff, note }, section.page,
        status === "matched" ? allEvidence : evidence);
    });
  }

  /** A customer's required wording, found anywhere on the BL. */
  private checkPhrases(phrases: string[], blDoc: BlDocument): SiBlCheck[] {
    return phrases.map((phrase, index) => {
      const found = this.blReader.findPhrase(blDoc, phrase);
      return SiBlComparerService.check({ id: `phrase-${index}`, label: "ข้อความที่ BL ต้องมี", expected: phrase,
        actual: found?.run.text ?? "", status: found ? "matched" : "missing",
        note: found ? undefined : "ไม่พบข้อความนี้ใน BL ตามที่กำหนดไว้สำหรับลูกค้านี้" }, 1, { si: [], bl: found?.located ?? [] });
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

  /**
   * Runs every check, or only those a customer profile lists, plus the profile's required BL wording.
   * The reference (left) document may be an SI or another BL, e.g. a confirmed BL against a new
   * draft; a BL reference is read box by box like the BL it is compared with.
   */
  compare(si: OcrPageModel[], bl: OcrPageModel[], profile?: CompareProfile): SiBlResult {
    const blDoc = this.blReader.read(bl);
    const referenceIsBl = BlFieldExtractorService.looksLikeBl(si);
    const siDoc = referenceIsBl ? null : this.siReader.read(si);
    const refDoc = referenceIsBl ? this.blReader.read(si) : null;
    const ref: Reference = refDoc ? {
      name: " BL ต้นฉบับ",
      field: field => {
        const value = this.blReader.field(refDoc, { ...field, bl: { ...field.bl, searchSiValue: false } });
        return value?.run.text.trim() ? value : null;
      },
    } : { name: " SI", field: field => this.siReader.field(siDoc!, field) };
    const enabled = (id: string) => !profile || profile.checks.includes(id);
    const goods = refDoc ? (enabled("marks") || enabled("description") ? [this.checkGoodsBetweenBls(refDoc, blDoc)] : []) :
      this.checkGoods(this.siReader.goods(si, siDoc!), blDoc).filter(check => enabled(check.id));
    const checks = [
      ...SI_BL_FIELDS.filter(field => enabled(field.id)).flatMap(field => this.checkField(field, ref, blDoc)),
      ...(enabled("onboardNotation") ? this.checkOnboardNotation(ref, blDoc, Boolean(profile)) : []),
      ...goods,
      ...(enabled("blankFields") ? this.checkBlankFields(blDoc) : []),
      ...this.checkPhrases(profile?.requiredPhrases ?? [], blDoc),
    ];
    const reference = refDoc ? this.blReader.headings(refDoc) : this.siReader.headings(siDoc!).map(heading => ({
      page: heading.label.page, title: heading.title, value: heading.value?.run.text.trim() ?? "", fieldId: heading.fieldId,
    }));
    return { checks, siPages: si.length, blPages: bl.length, referenceKind: referenceIsBl ? "BL" : "SI",
      headings: { reference, bl: this.blReader.headings(blDoc) } };
  }
}
