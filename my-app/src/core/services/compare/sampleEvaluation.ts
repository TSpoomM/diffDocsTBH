import type { BlCarrierModel } from "@/core/models/compare/blForm.model";
import type { CompareProfile } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SiBlCheck, SiBlStatus } from "@/core/models/compare/siBl.model";
import { DocumentRules } from "./documentRules";
import { SiBlComparerService } from "./siBlComparer.service";
import { SiHeadingAnalyzerService } from "./siHeadingAnalyzer.service";
import { SI_BL_FIELDS } from "./siBlFields";
import { TemplateRules } from "./templateRules";

/**
 * One real job from the sample set: the SI, each draft the carrier sent, and the BL the
 * reviewer finally accepted. Folder layout: <carrier>/<job>/SI.pdf, DRAFT1.pdf, DRAFT2.pdf…, FINAL.pdf.
 */
export type SampleJob = {
  carrier: string;
  job: string;
  si: OcrPageModel[];
  drafts: { name: string; pages: OcrPageModel[] }[];
  final: OcrPageModel[] | null;
  note?: string;
  /** What the reviewer marked on each draft (expected.json beside the job), when someone wrote it down. */
  expected?: ExpectedEdit[];
  /** Checks people reported as read wrongly on a draft ("ระบบอ่านผิด"): they must not come back. */
  wrongFlags?: WrongFlag[];
};

/** A flag someone reported as a misread: the check and what the system read from the BL then. */
export type WrongFlag = { draft: string; checkId: string; actual: string; what: string };

/**
 * One correction from the reviewer's edit sheet: what the system should have flagged on that draft.
 * `section` is the BL box the reviewer wrote on; `checks` are the check ids (without "-0") that count as
 * catching it (default: the checks that report on that box); `find` (a pattern, case ignored) ties the flag to this spot when one check covers several
 * (blank-0 LOT vs blank-1 DOP). `fromSi: false` marks a correction made from knowledge outside the SI,
 * which no comparison with the SI can find; it is reported apart.
 */
export type ExpectedEdit = { draft: string; section: string; what: string; checks?: string[]; find?: string; fromSi?: boolean };

/** One edit-sheet correction and what the system did about it. */
export type ExpectedResult = ExpectedEdit & {
  caught: boolean;
  /** The flag sat in the box the reviewer wrote on, not only in a list elsewhere (spelling, checklist). */
  rightSection: boolean;
  /** The checks that caught it, e.g. "notify (conflict)". */
  by: string[];
  /** The draft has no file to compare (only the reviewer's scan of it). */
  noDraft?: boolean;
};

export type SampleFlag = { id: string; label: string; status: SiBlStatus; expected: string; actual: string; note?: string };

/** A box the reviewer had corrected between a draft and the final BL, and whether the system flagged it on the draft. */
export type SampleCorrection = { id: string; label: string; draft: string; final: string; caught: boolean; draftStatus: SiBlStatus | null };

export type SampleJobReport = {
  carrier: string;
  job: string;
  note?: string;
  form: BlCarrierModel | null;
  /** Red or amber checks on the accepted BL: each is a false alarm, or an SI mistake the reviewer let through. */
  finalFlags: SampleFlag[];
  /** Checks on the accepted BL sent to a person (blue). */
  finalReviews: number;
  drafts: { name: string; flags: number; corrections: SampleCorrection[];
    /** Red / amber flags on this draft that match no edit-sheet correction (only counted when the sheet is written down). */
    extra?: SampleFlag[] }[];
  /** The edit sheet item by item, when the job has expected.json. */
  expected?: ExpectedResult[];
  /** Each reported misread, and whether the system still flags it the same way. */
  wrongFlags?: (WrongFlag & { fixed: boolean })[];
  error?: string;
};

/** How a carrier did against its reviewers' edit sheets. */
export type ExpectedSummary = { carrier: string; total: number; caught: number; rightSection: number; outsideSi: number; outsideCaught: number; extra: number;
  /** Reported misreads, and how many no longer happen. */
  misreads: number; misreadsFixed: number };

export type SampleCarrierSummary = {
  carrier: string;
  jobs: number;
  /** Jobs whose accepted BL got no red or amber check. */
  cleanFinals: number;
  finalFlags: number;
  corrections: number;
  caught: number;
  unknownForm: boolean;
};

const PROBLEM: SiBlStatus[] = ["conflict", "missing"];
const GOODS = new Set(["marks", "description", "goods"]);
const PARTIES = new Set(["shipper", "consignee", "notify"]);
const BOXES = new Set(SI_BL_FIELDS.map(field => field.id));
/**
 * The checks that report on the box a reviewer wrote on. A catch by any other check (the spelling list,
 * the checklist) still counts, but a person has to see which box it belongs to.
 */
const SECTION_FAMILY: Record<string, string[]> = {
  marks: ["marks", "goods", "blank", "marksLabel", "phrase"],
  description: ["description", "goods", "net", "weightWording", "blank", "phrase"],
  shipper: ["shipper", "forbidden"],
  consignee: ["consignee", "email", "phoneCode"],
  notify: ["notify", "email", "phoneCode"],
  vessel: ["vessel", "vesselConsistency", "onboardNotation"],
  onboardNotation: ["onboardNotation", "onboard"],
  freeTime: ["freeTime"],
  agent: ["checklist"],
};

/**
 * Measures the reader on real jobs without anyone marking answers: the accepted BL should pass
 * (its red flags are false alarms to look at), and every box the reviewer corrected between a
 * draft and the accepted BL should have been flagged on that draft (recall).
 */
export class SampleEvaluation {
  private readonly comparer = new SiBlComparerService();

  constructor(private readonly profile: CompareProfile = SampleEvaluation.defaultProfile()) {}

  /** The rules ticked on a new comparison before anyone changes them. */
  static defaultProfile(): CompareProfile {
    const presets = DocumentRules.presets();
    return DocumentRules.build(presets, DocumentRules.defaults(presets));
  }

  private static flag(check: SiBlCheck): SampleFlag {
    return { id: check.id, label: check.label, status: check.status, expected: check.expected, actual: check.actual, note: check.note };
  }

  /** Same box on both sides; goods are one check against another BL but marks / description against an SI. */
  private static sameCheck(changeId: string, checkId: string): boolean {
    if (changeId === checkId || (GOODS.has(changeId) && GOODS.has(checkId))) return true;
    // Checks with no box of their own catch corrections too: a misspelt word (TRAINGLE in the marks,
    // SHENGHAI in the notify), missing wording the checklist asks for, a cut-off e-mail in a party box.
    const kind = checkId.replace(/-\d+$/, "");
    if (GOODS.has(changeId)) return kind === "spelling" || kind === "checklist";
    return PARTIES.has(changeId) && (kind === "spelling" || kind === "email" || checkId === `phoneCode-${changeId}`);
  }

  /**
   * A check's id as the edit sheet's sections know it. Template checks are "tpl:<region>:<rule>", named by the
   * admin: one answers the edit sheet's box all the same, by the field its region is on.
   */
  private static idOf(check: Pick<SiBlCheck, "id" | "label">): string {
    return check.id.startsWith("tpl:") ? TemplateRules.fieldOf(check.label) : check.id;
  }

  /** "blank-1" → "blank", "phoneCode-notify" → "phoneCode"; a template check → its field. */
  private static kind(check: Pick<SiBlCheck, "id" | "label">): string {
    return SampleEvaluation.idOf(check).split("-")[0];
  }

  /** The flags on one draft that answer one edit-sheet correction. */
  private static answering(edit: ExpectedEdit, checks: SiBlCheck[]): SiBlCheck[] {
    const pattern = edit.find ? new RegExp(edit.find, "i") : null;
    return checks.filter(check => check.status !== "matched" && (edit.checks ?? SECTION_FAMILY[edit.section] ?? [edit.section]).includes(SampleEvaluation.kind(check)) &&
      (!pattern || pattern.test([check.label, check.expected, check.actual, check.note ?? ""].join("\n"))));
  }

  /** Each edit-sheet correction against the checks of its draft. */
  static expectedResults(expected: ExpectedEdit[], draftChecks: Map<string, SiBlCheck[]>): ExpectedResult[] {
    return expected.map(edit => {
      const checks = draftChecks.get(edit.draft);
      if (!checks) return { ...edit, caught: false, rightSection: false, by: [], noDraft: true };
      const flagged = SampleEvaluation.answering(edit, checks);
      const family = SECTION_FAMILY[edit.section] ?? [edit.section];
      return { ...edit, caught: flagged.length > 0, by: flagged.map(check => `${check.id} (${check.status})`),
        rightSection: flagged.some(check => family.includes(SampleEvaluation.kind(check))) };
    });
  }

  /** The rules ticked by default for this SI: the presets and what the SI itself suggests (the STR marks). */
  private profileFor(si: OcrPageModel[]): CompareProfile {
    const suggested = DocumentRules.fromSi(new SiHeadingAnalyzerService().analyze(structuredClone(si)));
    const extra = DocumentRules.build(suggested, DocumentRules.defaults(suggested));
    return { ...this.profile, checklist: [...this.profile.checklist ?? [], ...extra.checklist ?? []],
      headingRules: [...this.profile.headingRules ?? [], ...extra.headingRules ?? []],
      forbiddenPhrases: [...this.profile.forbiddenPhrases ?? [], ...extra.forbiddenPhrases ?? []],
      weightWording: this.profile.weightWording || extra.weightWording };
  }

  /** What changed from `draft` to `final`, read box by box as the comparer reads a BL against a BL. */
  private corrections(draft: OcrPageModel[], final: OcrPageModel[], draftChecks: SiBlCheck[]): SampleCorrection[] {
    const changes = this.comparer.compare(structuredClone(final), structuredClone(draft), { requiredPhrases: [], blForms: this.profile.blForms })
      // Words only the draft has come back as "review" between two BLs; they are still a correction.
      .checks.filter(check => check.status !== "matched" && !check.manual && (BOXES.has(check.id) || GOODS.has(check.id)));
    return changes.map(change => {
      const flagged = draftChecks.filter(check => SampleEvaluation.sameCheck(change.id, SampleEvaluation.idOf(check)));
      const worst = flagged.find(check => check.status !== "matched") ?? flagged[0];
      return { id: change.id, label: change.label, draft: change.actual, final: change.expected,
        caught: flagged.some(check => check.status !== "matched"), draftStatus: worst?.status ?? null };
    });
  }

  job(sample: SampleJob): SampleJobReport {
    const report: SampleJobReport = { carrier: sample.carrier, job: sample.job, note: sample.note, form: null,
      finalFlags: [], finalReviews: 0, drafts: [] };
    try {
      const profile = this.profileFor(sample.si);
      if (sample.final) {
        const result = this.comparer.compare(structuredClone(sample.si), structuredClone(sample.final), profile);
        report.form = result.blForm ?? null;
        report.finalFlags = result.checks.filter(check => PROBLEM.includes(check.status)).map(SampleEvaluation.flag);
        report.finalReviews = result.checks.filter(check => check.status === "review").length;
      }
      const draftChecks = new Map<string, SiBlCheck[]>();
      for (const draft of sample.drafts) {
        const result = this.comparer.compare(structuredClone(sample.si), structuredClone(draft.pages), profile);
        report.form ??= result.blForm ?? null;
        draftChecks.set(draft.name, result.checks);
        report.drafts.push({ name: draft.name, flags: result.checks.filter(check => PROBLEM.includes(check.status)).length,
          corrections: sample.final ? this.corrections(draft.pages, sample.final, result.checks) : [] });
      }
      if (sample.wrongFlags) {
        const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
        report.wrongFlags = sample.wrongFlags.map(flag => ({ ...flag, fixed: !(draftChecks.get(flag.draft) ?? [])
          .some(check => check.id === flag.checkId && check.status !== "matched" && same(check.actual, flag.actual)) }));
      }
      if (sample.expected) {
        report.expected = SampleEvaluation.expectedResults(sample.expected, draftChecks);
        for (const draft of report.drafts) {
          const answered = new Set(report.expected.filter(result => result.draft === draft.name)
            .flatMap(result => result.by.map(by => by.replace(/ \(.*\)$/, ""))));
          draft.extra = (draftChecks.get(draft.name) ?? [])
            .filter(check => PROBLEM.includes(check.status) && !answered.has(check.id)).map(SampleEvaluation.flag);
        }
      }
    } catch (error) {
      report.error = error instanceof Error ? error.stack ?? error.message : String(error);
    }
    return report;
  }

  static summary(reports: SampleJobReport[]): SampleCarrierSummary[] {
    const carriers = [...new Set(reports.map(report => report.carrier))];
    return carriers.map(carrier => {
      const jobs = reports.filter(report => report.carrier === carrier);
      const corrections = jobs.flatMap(job => job.drafts.flatMap(draft => draft.corrections));
      return {
        carrier, jobs: jobs.length,
        cleanFinals: jobs.filter(job => !job.error && !job.finalFlags.length).length,
        finalFlags: jobs.reduce((sum, job) => sum + job.finalFlags.length, 0),
        corrections: corrections.length,
        caught: corrections.filter(correction => correction.caught).length,
        unknownForm: jobs.some(job => job.form && !job.form.known),
      };
    });
  }

  /** Per carrier, the jobs whose edit sheet is written down: corrections caught, in the right box, and extra flags. */
  static expectedSummary(reports: SampleJobReport[]): ExpectedSummary[] {
    const withSheet = reports.filter(report => report.expected || report.wrongFlags);
    return [...new Set(withSheet.map(report => report.carrier))].map(carrier => {
      const jobs = withSheet.filter(report => report.carrier === carrier);
      const results = jobs.flatMap(job => job.expected ?? []);
      const misreads = jobs.flatMap(job => job.wrongFlags ?? []);
      const fromSi = results.filter(result => result.fromSi !== false);
      const outside = results.filter(result => result.fromSi === false);
      return { carrier, total: fromSi.length, caught: fromSi.filter(result => result.caught).length,
        rightSection: fromSi.filter(result => result.rightSection).length,
        outsideSi: outside.length, outsideCaught: outside.filter(result => result.caught).length,
        extra: jobs.reduce((sum, job) => sum + job.drafts.reduce((count, draft) => count + (draft.extra?.length ?? 0), 0), 0),
        misreads: misreads.length, misreadsFixed: misreads.filter(flag => flag.fixed).length };
    });
  }

  /** The report as Markdown, worst carriers first, for people to read and to diff between runs. */
  static markdown(reports: SampleJobReport[]): string {
    const percent = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : "-";
    const cell = (text: string) => text.replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 120);
    const summary = SampleEvaluation.summary(reports).sort((a, b) => b.finalFlags / b.jobs - a.finalFlags / a.jobs);
    const sheets = SampleEvaluation.expectedSummary(reports);
    const sum = (key: keyof Omit<ExpectedSummary, "carrier">) => sheets.reduce((total, row) => total + row[key], 0);
    const sheetLines = sheets.length ? [
      "## เทียบกับใบแก้ไขของผู้ตรวจ (ตัววัดหลัก)", "",
      "- **จับได้**: จุดที่ผู้ตรวจเขียนสั่งแก้ใน draft ที่ระบบแจ้ง (แดง ส้ม หรือฟ้า) ในรอบเดียวกัน",
      "- **ถูกช่อง**: แจ้งในช่องที่ผู้ตรวจเขียนแก้ ไม่ใช่แค่ในรายการรวม (คำสะกดผิด / รายการให้คนเช็ก)",
      "- **นอก SI**: จุดที่ผู้ตรวจแก้จากความรู้ที่ไม่อยู่ใน SI ระบบไม่มีทางรู้ จึงแยกไว้ ไม่นับรวม",
      "- **แจ้งนอกใบแก้ไข**: จุดแดง/ส้มใน draft ที่ไม่ตรงกับข้อไหนในใบแก้ไข (SI ผิดเอง หรือแจ้งเกิน)",
      "- **อ่านผิดที่เคยแจ้ง**: จุดที่ผู้ใช้กด “ระบบอ่านผิด” ไว้ แก้แล้วกี่จุด (ต้องไม่กลับมาอีก)", "",
      "| สายเรือ | จับได้ | ถูกช่อง | นอก SI | แจ้งนอกใบแก้ไข | อ่านผิดที่เคยแจ้ง (แก้แล้ว) |", "|---|---|---|---|---|---|",
      ...sheets.map(row => `| ${row.carrier} | ${row.caught}/${row.total} (${percent(row.caught, row.total)}) | ` +
        `${row.rightSection}/${row.total} | ${row.outsideSi} | ${row.extra} | ${row.misreadsFixed}/${row.misreads} |`),
      `| **รวม** | **${sum("caught")}/${sum("total")} (${percent(sum("caught"), sum("total"))})** | ${sum("rightSection")}/${sum("total")} | ` +
        `${sum("outsideSi")} | ${sum("extra")} | ${sum("misreadsFixed")}/${sum("misreads")} |`,
      "",
    ] : [];
    const lines = [
      "# ผลประเมินระบบตรวจ BL กับงานจริง", "",
      ...sheetLines,
      "## เทียบ DRAFT กับ FINAL (นับเอง ไม่ใช่ใบแก้ไข)", "",
      "- **แจ้งผิดใน FINAL**: BL ที่ผ่านการตรวจแล้วควรไม่มีจุดแดง/ส้ม ทุกจุดที่เจอคือแจ้งผิด (หรือ SI ผิดเองแล้วคนตรวจปล่อยผ่าน)",
      "- **จับได้**: ช่องที่คนตรวจสั่งแก้จาก DRAFT จนเป็น FINAL ระบบแจ้งไว้ใน DRAFT กี่ช่อง", "",
      "| สายเรือ | งาน | FINAL ผ่านสะอาด | แจ้งผิดใน FINAL | จับได้ | ฟอร์ม |", "|---|---|---|---|---|---|",
      ...summary.map(row => `| ${row.carrier} | ${row.jobs} | ${row.cleanFinals}/${row.jobs} | ${row.finalFlags} | ` +
        `${row.caught}/${row.corrections} (${percent(row.caught, row.corrections)}) | ${row.unknownForm ? "ยังไม่รู้จัก" : "รู้จัก"} |`),
      "",
    ];
    for (const report of [...reports].sort((a, b) => a.carrier.localeCompare(b.carrier) || a.job.localeCompare(b.job))) {
      lines.push(`## ${report.carrier} / ${report.job}`, "");
      if (report.form) lines.push(`ฟอร์ม: ${report.form.name ?? "ไม่รู้จัก"}${report.form.taught ? " (สอนแล้ว)" : ""}`, "");
      if (report.note) lines.push(`> ${report.note.trim().replace(/\n/g, "\n> ")}`, "");
      if (report.error) lines.push("```", report.error, "```", "");
      if (report.expected?.length) {
        const mark = (result: ExpectedResult) => result.noDraft ? "ไม่มีไฟล์ draft" : !result.caught ? "❌ พลาด" :
          result.rightSection ? "✅ ถูกช่อง" : "✅ จับได้ (คนละหัวข้อ)";
        lines.push("**ใบแก้ไข**", "", "| draft | ช่อง | ผู้ตรวจสั่ง | ผล | ระบบแจ้งด้วย |", "|---|---|---|---|---|",
          ...report.expected.map(result => `| ${result.draft} | ${result.section} | ${cell(result.what)}` +
            `${result.fromSi === false ? " (นอก SI)" : ""} | ${mark(result)} | ${cell(result.by.join(", "))} |`), "");
      }
      if (report.finalFlags.length) {
        lines.push("**แจ้งใน FINAL** (ควรเป็น 0)", "", "| หัวข้อ | สถานะ | SI | BL | หมายเหตุ |", "|---|---|---|---|---|",
          ...report.finalFlags.map(flag => `| ${flag.id} | ${flag.status} | ${cell(flag.expected)} | ${cell(flag.actual)} | ${cell(flag.note ?? "")} |`), "");
      }
      if (report.wrongFlags?.length) {
        lines.push("**อ่านผิดที่เคยแจ้ง**", "", "| draft | หัวข้อ | ระบบเคยอ่าน | ผู้แจ้งบอกว่า | ตอนนี้ |", "|---|---|---|---|---|",
          ...report.wrongFlags.map(flag => `| ${flag.draft} | ${flag.checkId} | ${cell(flag.actual)} | ${cell(flag.what)} | ` +
            `${flag.fixed ? "✅ แก้แล้ว" : "❌ ยังอ่านผิด"} |`), "");
      }
      for (const draft of report.drafts) {
        const missed = draft.corrections.filter(correction => !correction.caught);
        lines.push(`**${draft.name}**: แจ้ง ${draft.flags} จุด, จับได้ ${draft.corrections.length - missed.length}/${draft.corrections.length} ช่องที่ถูกสั่งแก้`, "");
        if (missed.length) {
          lines.push("| พลาด | DRAFT | FINAL |", "|---|---|---|",
            ...missed.map(correction => `| ${correction.id} | ${cell(correction.draft)} | ${cell(correction.final)} |`), "");
        }
        if (draft.extra?.length) {
          lines.push(`แจ้งนอกใบแก้ไข ${draft.extra.length} จุด`, "", "| หัวข้อ | สถานะ | SI | BL |", "|---|---|---|---|",
            ...draft.extra.map(flag => `| ${flag.id} | ${flag.status} | ${cell(flag.expected)} | ${cell(flag.actual)} |`), "");
        }
      }
    }
    return lines.join("\n");
  }
}
