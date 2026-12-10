import type { SiBlCheck, SiBlStatus } from "@/core/models/compare/siBl.model";
import type { BlFieldValue, Located, TextRun } from "@/core/models/compare/siBlField.model";
import { BlFieldExtractorService, type BlDocument } from "./blFieldExtractor.service";
import { DocLayoutService } from "./docLayout.service";
import { PACKAGES, SI_BL_FIELDS } from "./siBlFields";
import { SiBlValueService } from "./siBlValue.service";

/** One place the BL names the vessel, read as name + voyage ("SINAR BINTAN" + "925S"). */
type VesselMention = { where: string; text: string; name: string; voyage: string | null; value: BlFieldValue };

/** One line of the container list: the container, and the share of the cargo printed beside it. */
/** Totals the reference document states (the SI gives only totals), to hold the container lines against. */
export type ReferenceTotals = { name: string; packages: { value: number; located: Located[] } | null;
  gross: { value: number; located: Located[] } | null;
  /** The reference's cargo weight in tonnes (its quantity in MT, its net weight / 1000), to tell a CBM figure from a weight. */
  tonnes?: Tonnage[] };

/** A weight in tonnes, what it was read from, and where (in the reference when `fromReference`). */
export type Tonnage = { value: number; from: string; fromReference: boolean; located: Located[] };

export type ContainerLine = { number: string; packages: number | null; gross: number | null; cbm: number | null;
  run: TextRun; located: Located[];
  /** Where each figure sits on the line, so the check can mark the numbers it added up. */
  spots: { packages: Located[]; gross: Located[]; cbm: Located[] } };

/** ISO 6346: owner code (3 letters + U/J/Z), 6-digit serial, check digit. Spaces inside are allowed. */
const CONTAINER = /\b([A-Z]{3}[UJZ])\s?(\d{6})\s?(\d)\b/;
const GROSS = /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*KGS?\b/i;
const CBM = /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:CBM|M3)\b/gi;
const OCR_NOTE = "BL นี้อ่านด้วย OCR ตัวเลขที่ต่างอาจเป็นเพราะอ่านผิด โปรดตรวจด้วยตา";

/**
 * Checks a BL against itself, with no SI needed: every place it names the vessel names the
 * same one, container numbers are valid, and the container lines add up to the totals.
 * These catch errors the SI can't, e.g. a confirmed BL used as the reference that is itself wrong.
 */
export class BlConsistencyService {
  private readonly reader = new BlFieldExtractorService();

  private static check(base: Pick<SiBlCheck, "id" | "label" | "expected" | "actual" | "status" | "note" | "diff">,
    located: Located[], siLocated: Located[] = []): SiBlCheck {
    return { ...base, siPage: siLocated[0]?.page ?? 1, blPage: located[0]?.page ?? null,
      siRects: siLocated.map(entry => entry.rect), siRectPages: siLocated.map(entry => entry.page),
      blRects: located.length ? located.map(entry => entry.rect) : undefined,
      blRectPages: located.length ? located.map(entry => entry.page) : undefined };
  }

  private static isOcr(run: TextRun): boolean {
    return run.spans.length > 0 && run.spans.every(span => !span.item.fontName);
  }

  /** "M.V. EVER OATH 0576-105N" -> EVER OATH / 0576105N; the voyage is the first word with a digit. */
  static vesselParts(text: string): { name: string; voyage: string | null } {
    const words = text.toUpperCase().replace(/^\s*M\s*\.?\s*V\s*\.?\s+/, "")
      .replace(/\bV(?:OY(?:AGE)?)?\s*\.?\s*(?=\d)/g, "").split(/\s+/).filter(Boolean);
    const at = words.findIndex(word => /\d/.test(word));
    const name = (at < 0 ? words : words.slice(0, at)).map(word => word.replace(/[^A-Z]/g, "")).filter(Boolean).join(" ");
    return { name, voyage: at < 0 ? null : SiBlValueService.vessel(words[at]) };
  }

  /** ISO 6346 check digit of an owner code + serial ("GCXU226198" -> 4). */
  static containerCheckDigit(code: string): number {
    const letter = (char: string) => {
      // A = 10, skipping multiples of 11 (11, 22, 33).
      let value = 10;
      for (let code = 65; code < char.charCodeAt(0); code++) value += [11, 22, 33].includes(value + 1) ? 2 : 1;
      return value;
    };
    const sum = [...code].reduce((total, char, index) => total + (/\d/.test(char) ? Number(char) : letter(char)) * 2 ** index, 0);
    return (sum % 11) % 10;
  }

  private vesselMentions(doc: BlDocument): VesselMention[] {
    const field = SI_BL_FIELDS.find(candidate => candidate.id === "vessel")!;
    const mention = (where: string, value: BlFieldValue | null | undefined): VesselMention[] => {
      const text = value?.run.text.trim();
      if (!value || !text) return [];
      const parts = BlConsistencyService.vesselParts(text);
      return parts.name ? [{ where, text, ...parts, value }] : [];
    };
    const box = mention("ช่อง Ocean vessel", this.reader.field(doc, { ...field, bl: { labels: field.bl.labels } }));
    // Header lines on continuation pages ("VESSEL VOYAGE: ...", "M.V. ..."); the notation is read separately.
    const headers = this.reader.patternValues(doc, (field.bl.patterns ?? []).filter(pattern => !/SHIPPED/.test(pattern.source)))
      .flatMap(value => mention(`หัวกระดาษหน้า ${value.page}`, value));
    const notation = mention("Shipped on board", this.reader.shippedOnBoard(doc)?.vessel);
    // One mention per place: the same line is found as a segment, a row and a paragraph.
    const seen = new Set<string>();
    return [...box, ...headers, ...notation].filter(entry => {
      const key = `${entry.where}|${entry.name}|${entry.voyage ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Every place the BL names the vessel must name the same one. A different name on the same
   * voyage is a typo (XN.214 draft: SINAR BANDUNG V.925S beside SINAR BINTAN 925S). A different
   * name on a different voyage may be a feeder vessel, so a person decides.
   */
  checkVessel(doc: BlDocument): SiBlCheck[] {
    const mentions = this.vesselMentions(doc);
    if (mentions.length < 2) return [];
    const [reference, ...others] = mentions;
    const key = (name: string) => name.replace(/\s/g, "");
    const verdict = (other: VesselMention): SiBlStatus => {
      // The same characters split differently: a name with a number, the voyage joined by a hyphen
      // (MAERSK: "HE YUAN SHUN 89 648N" in the box, "HE YUAN SHUN 89-648N" in the notation).
      if (SiBlValueService.vessel(reference.text) === SiBlValueService.vessel(other.text)) return "matched";
      const sameVoyage = reference.voyage !== null && reference.voyage === other.voyage;
      const voyagesDiffer = reference.voyage !== null && other.voyage !== null && reference.voyage !== other.voyage;
      if (key(reference.name) !== key(other.name)) {
        return sameVoyage && !BlConsistencyService.isOcr(other.value.run) ? "conflict" : "review";
      }
      return voyagesDiffer ? (BlConsistencyService.isOcr(other.value.run) ? "review" : "conflict") : "matched";
    };
    const judged = others.map(other => ({ other, status: verdict(other) }));
    const differing = judged.filter(entry => entry.status !== "matched");
    const status: SiBlStatus = differing.some(entry => entry.status === "conflict") ? "conflict" : differing.length ? "review" : "matched";
    const describe = (entry: VesselMention) => `${entry.where}: ${entry.text}`;
    const shown = differing.length ? differing.map(entry => entry.other) : others;
    const note = status === "conflict" ? "ชื่อเรือหรือเที่ยวเรือในจุดต่าง ๆ ของ BL ไม่ตรงกันเอง" :
      status === "review" ? "ชื่อเรือใน BL ต่างกันและเที่ยวเรือไม่ตรงกัน อาจเป็นเรือ feeder ที่ถ่ายลำ โปรดตรวจว่าถูกต้อง" : undefined;
    // "V." / "VOY." before a voyage number is formatting, not a different vessel.
    const words = (text: string) => SiBlValueService.tokens(text, ["V", "VOY", "VOYAGE", "M"]);
    const ops = differing.length ? SiBlValueService.diff(words(reference.text), words(differing[0].other.text)) : [];
    return [BlConsistencyService.check({ id: "vesselConsistency", label: "ชื่อเรือใน BL เหมือนกันทุกจุด", status, note,
      expected: describe(reference), actual: shown.map(describe).join(" · "),
      diff: differing.length ? SiBlValueService.parts(ops, reference.text, differing[0].other.text) : undefined,
    }, [reference, ...shown].flatMap(entry => entry.value.located))];
  }

  /** The container list: lines holding a container number and a weight, one per container. */
  containers(doc: BlDocument): ContainerLine[] {
    const found = new Map<string, ContainerLine>();
    for (const run of doc.rows) {
      const upper = run.text.toUpperCase();
      const match = upper.match(CONTAINER);
      if (!match || match.index === undefined) continue;
      const rest = upper.slice(match.index + match[0].length);
      const gross = rest.match(GROSS);
      if (!gross) continue;
      const number = `${match[1]}${match[2]}${match[3]}`;
      if (found.has(number)) continue;
      const packages = rest.match(PACKAGES);
      const cbm = [...rest.matchAll(CBM)][0];
      const value = (text: string | undefined) => text === undefined ? null : parseFloat(text.replace(/,/g, ""));
      const offset = match.index + match[0].length;
      const spot = (hit: RegExpMatchArray | undefined, text: string | undefined) => hit?.index === undefined || !text ? [] :
        DocLayoutService.locate(run, offset + hit.index, offset + hit.index + text.length);
      found.set(number, { number, run, packages: value(packages?.[1].match(/^[\d,]+/)?.[0]), gross: value(gross[1]),
        cbm: value(cbm?.[1]), located: DocLayoutService.locate(run, match.index, offset),
        spots: { packages: spot(packages ?? undefined, packages?.[1]), gross: spot(gross, gross[0]), cbm: spot(cbm, cbm?.[0]) } });
    }
    return [...found.values()];
  }

  /** Every container number carries a valid ISO 6346 check digit. */
  checkContainerNumbers(doc: BlDocument, containers = this.containers(doc)): SiBlCheck[] {
    if (!containers.length) return [];
    const invalid = containers.filter(line => BlConsistencyService.containerCheckDigit(line.number.slice(0, 10)) !== Number(line.number[10]));
    const ocr = invalid.some(line => BlConsistencyService.isOcr(line.run));
    const status: SiBlStatus = !invalid.length ? "matched" : ocr ? "review" : "conflict";
    return [BlConsistencyService.check({ id: "containerNumbers", label: "เลขตู้ถูกต้อง", status,
      expected: `เลขตู้ ${containers.length} ตู้ ต้องมีเลขตรวจสอบ (หลักสุดท้าย) ถูกต้องตาม ISO 6346`,
      actual: invalid.length ? invalid.map(line => line.number).join(", ") : containers.map(line => line.number).join(", "),
      note: invalid.length ? `เลขตู้ที่หลักสุดท้ายไม่ถูกต้อง: ${invalid.map(line =>
        `${line.number} (ควรเป็น ${BlConsistencyService.containerCheckDigit(line.number.slice(0, 10))})`).join(", ")}` +
        (ocr ? ` · ${OCR_NOTE}` : "") : undefined,
    }, (invalid.length ? invalid : containers).flatMap(line => line.located))];
  }

  /** Largest CBM figure on the BL outside the container lines: the total measurement. */
  private totalCbm(doc: BlDocument, containers: ContainerLine[]): { value: number; located: Located[] } | null {
    const lines = new Set(containers.map(line => line.run));
    let best: { value: number; located: Located[] } | null = null;
    for (const run of doc.rows.filter(row => !lines.has(row))) {
      for (const match of run.text.matchAll(CBM)) {
        const value = parseFloat(match[1].replace(/,/g, ""));
        if (match.index !== undefined && (!best || value > best.value)) {
          best = { value, located: DocLayoutService.locate(run, match.index, match.index + match[0].length) };
        }
      }
    }
    return best;
  }

  /**
   * The total measurement (CBM). Carriers copy the weight in tonnes into it: "QUANTITY: 201.6MTS" became
   * "201.6000" under Measurement (KMTC YY.163, RCL YY.218), "QUANTITY(MT): 100.800" became "100.800CBM" (ONE
   * YP.114); the reviewers wrote the real volume. A measurement equal to the cargo's weight in tonnes (the
   * quantity in MT or the net weight / 1000, on the BL or in the reference) is flagged; a Measurement box
   * left empty is missing (MAERSK YN.173 draft 1). On a scan whose box title was not read, a figure standing
   * alone that equals the tonnage ("201.6000") goes to a person.
   */
  checkMeasurement(doc: BlDocument, containers = this.containers(doc), reference?: ReferenceTotals): SiBlCheck[] {
    const base = { id: "measurement", label: "Measurement (CBM)" };
    const weights = [...this.tonnes(doc), ...(reference?.tonnes ?? [])];
    const format = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 4 });
    const sameAs = (value: number) => weights.find(weight => Math.abs(weight.value - value) < 0.005);
    const box = this.measurementBox(doc);
    const total = this.totalCbm(doc, containers) ?? box?.value ?? null;
    // A scan (no text layer): "210.0000" may have been read as "201.6000".
    const ocr = !doc.segments.some(segment => segment.run.spans.some(span => span.item.fontName));
    if (!total) {
      const lone = box ? null : this.loneTonnage(doc, sameAs);
      if (lone) {
        return [BlConsistencyService.check({ ...base, status: "review", expected: "ปริมาตรรวม (CBM)", actual: lone.text,
          note: `ตัวเลข ${lone.text} ใน BL เท่ากับน้ำหนัก ${format(lone.weight.value)} ตัน (${lone.weight.from}) ถ้าเป็นช่อง Measurement แปลว่าสายเรือใส่น้ำหนักลงช่องปริมาตร โปรดตรวจ` },
        [...lone.located, ...lone.weight.located], lone.weight.fromReference ? lone.weight.located : [])];
      }
      if (!box) return [];
      return [BlConsistencyService.check({ ...base, status: "missing", expected: "ปริมาตรรวม (CBM)", actual: "",
        note: `ช่อง ${box.title} ใน BL ว่าง โปรดให้สายเรือใส่ปริมาตรรวม` }, box.located)];
    }
    const weight = sameAs(total.value);
    return [BlConsistencyService.check({ ...base, status: weight ? (ocr ? "review" : "conflict") : "matched",
      expected: weights.length ? `ปริมาตร (CBM) ไม่ใช่น้ำหนักเป็นตัน (${format(weights[0].value)} MT)` : "ปริมาตรรวม (CBM)",
      actual: `${format(total.value)} CBM`,
      note: weight ? `ปริมาตร ${format(total.value)} เท่ากับน้ำหนัก ${format(weight.value)} ตัน (${weight.from}) สายเรือน่าจะใส่น้ำหนักลงช่องปริมาตร โปรดตรวจปริมาตรจริง${ocr ? ` · ${OCR_NOTE}` : ""}` : undefined,
    }, weight && !weight.fromReference ? [...total.located, ...weight.located] : total.located,
    weight?.fromReference ? weight.located : [])];
  }

  /** The figure under a Measurement / CBM box title, when the BL prints it without a unit ("201.6000"). */
  private measurementBox(doc: BlDocument): { title: string; value: { value: number; located: Located[] } | null; located: Located[] } | null {
    const heading = [...doc.headings].find(segment => /\bMEASUREMENT\b|\bCU\.?\s*METRES?\b|\(\s*(?:CBM|M3)\s*\)/i.test(segment.text));
    if (!heading) return null;
    const content = this.reader.boxContent(doc, heading);
    for (const segment of DocLayoutService.readingOrder(content)) {
      const match = segment.text.match(/^\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+|\d+)\s*(?:CBM|M3)?\s*$/i);
      if (match?.index === undefined) continue;
      const start = segment.text.indexOf(match[1]);
      return { title: heading.text.trim(), value: { value: parseFloat(match[1].replace(/,/g, "")),
        located: DocLayoutService.locate(segment.run, start, start + match[1].length) }, located: DocLayoutService.locateAll(heading.run) };
    }
    return { title: heading.text.trim(), value: null, located: DocLayoutService.locateAll(heading.run) };
  }

  /** A figure printed on its own with three or four decimals ("201.6000"), equal to the tonnage. */
  private loneTonnage(doc: BlDocument, sameAs: (value: number) => Tonnage | undefined) {
    for (const segment of doc.segments) {
      const match = segment.text.match(/^\s*(\d{1,3}(?:,\d{3})*\.\d{3,4})\s*$/);
      const weight = match ? sameAs(parseFloat(match[1].replace(/,/g, ""))) : undefined;
      if (match && weight) return { text: match[1], weight, located: DocLayoutService.locateAll(segment.run) };
    }
    return null;
  }

  /** The cargo weight in tonnes as these lines state it: "QUANTITY: 201.6MTS", "QUANTITY(MT): 100.800". */
  static tonnesIn(runs: TextRun[], fromReference = false): Tonnage[] {
    for (const run of runs) {
      const match = run.text.match(/QUANTITY\s*(\(\s*MT\s*\))?\s*:?\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*(M\.?\s?TS?\b|M\/T\b)?/i);
      if (match?.index === undefined || !(match[1] || match[3])) continue;
      return [{ value: parseFloat(match[2].replace(/,/g, "")), from: match[0].trim(), fromReference,
        located: DocLayoutService.locate(run, match.index, match.index + match[0].length) }];
    }
    return [];
  }

  /** The BL's own tonnage: its quantity in MT and its net weight in tonnes. */
  private tonnes(doc: BlDocument): Tonnage[] {
    const net = this.reader.field(doc, SI_BL_FIELDS.find(field => field.id === "net")!);
    const kgs = net?.run.text ? SiBlValueService.number(net.run.text) : null;
    return [...BlConsistencyService.tonnesIn(doc.rows),
      ...(net && kgs ? [{ value: kgs / 1000, from: `NET WEIGHT ${net.run.text.trim()}`, fromReference: false, located: net.located }] : [])];
  }

  /**
   * Container lines add up to the totals: packages (10 x 16 = 160), gross weight (10 x 20,640 =
   * 206,400 KGS) and measurement, against the BL's own totals and, when given, the SI's (the SI
   * states only the total; the BL splits it by container). A figure is summed only when every
   * line has it.
   */
  checkContainerTotals(doc: BlDocument, containers = this.containers(doc), reference?: ReferenceTotals): SiBlCheck[] {
    if (containers.length < 2) return [];
    const field = (id: string) => this.reader.field(doc, SI_BL_FIELDS.find(candidate => candidate.id === id)!);
    const fromField = (id: string) => {
      const value = field(id);
      const number = value?.run.text ? SiBlValueService.number(value.run.text) : null;
      return value && number !== null ? { value: number, located: value.located } : null;
    };
    const metrics = [
      { label: "จำนวนหีบห่อ", unit: "", key: "packages" as const, pick: (line: ContainerLine) => line.packages, bl: fromField("packages"), si: reference?.packages ?? null },
      { label: "น้ำหนักรวม", unit: " KGS", key: "gross" as const, pick: (line: ContainerLine) => line.gross, bl: fromField("gross"), si: reference?.gross ?? null },
      { label: "ปริมาตร", unit: " CBM", key: "cbm" as const, pick: (line: ContainerLine) => line.cbm, bl: this.totalCbm(doc, containers), si: null },
    ].filter(metric => (metric.bl || metric.si) && containers.every(line => metric.pick(line) !== null));
    if (!metrics.length) return [];
    const format = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 3 });
    const same = (a: number, b: number) => Math.abs(a - b) < 0.01;
    const results = metrics.map(metric => {
      const sum = containers.reduce((total, line) => total + metric.pick(line)!, 0);
      return { ...metric, sum, blOk: !metric.bl || same(sum, metric.bl.value), siOk: !metric.si || same(sum, metric.si.value) };
    });
    const wrong = results.filter(result => !result.blOk || !result.siOk);
    const ocr = containers.some(line => BlConsistencyService.isOcr(line.run));
    const status: SiBlStatus = !wrong.length ? "matched" : ocr ? "review" : "conflict";
    const refName = reference?.name ?? "SI";
    const line = (result: (typeof results)[number]) => [
      `${result.label} ${containers.length} ตู้รวมกัน ${format(result.sum)}${result.unit}`,
      result.bl ? `ยอดรวมใน BL ${format(result.bl.value)}${result.unit}${result.blOk ? "" : " ✗"}` : "",
      result.si ? `ใน ${refName} ${format(result.si.value)}${result.unit}${result.siOk ? "" : " ✗"}` : "",
    ].filter(Boolean).join(" · ");
    const against = reference ? `ยอดรวมใน BL และใน ${refName}` : "ยอดรวมใน BL";
    const base = { id: "containerTotals", label: "น้ำหนัก/จำนวนแต่ละตู้ รวมแล้วเท่ากับยอดรวม", status,
      expected: `ผลรวมรายตู้ (${containers.length} ตู้) ต้องเท่ากับ${against}: ${results.map(result => result.label).join(", ")}`,
      actual: results.map(line).join(" | "),
      note: wrong.length ? `ยอดไม่ตรงกัน: ${wrong.map(line).join(" | ")}${ocr ? ` · ${OCR_NOTE}` : ""}` : undefined,
    };
    // Mark every figure that was added up, on each container line, beside the totals it was held against,
    // so a matched check shows its working too. When a sum is off, only that figure's numbers are marked.
    const shown = wrong.length ? wrong : results;
    return [BlConsistencyService.check(base,
      [...shown.flatMap(result => result.bl?.located ?? []), ...shown.flatMap(result => containers.flatMap(entry => entry.spots[result.key]))],
      shown.flatMap(result => result.si?.located ?? []))];
  }
}
