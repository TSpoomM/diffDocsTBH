import type { BlCarrierModel } from "@/core/models/compare/blForm.model";
import type { CompareProfile } from "@/core/models/compare/customerProfile.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SiBlCheck, SiBlStatus } from "@/core/models/compare/siBl.model";
import { DocumentRules } from "./documentRules";
import { SiBlComparerService } from "./siBlComparer.service";
import { SiHeadingAnalyzerService } from "./siHeadingAnalyzer.service";
import { SI_BL_FIELDS } from "./siBlFields";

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
  drafts: { name: string; flags: number; corrections: SampleCorrection[] }[];
  error?: string;
};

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
      const flagged = draftChecks.filter(check => SampleEvaluation.sameCheck(change.id, check.id));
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
      for (const draft of sample.drafts) {
        const result = this.comparer.compare(structuredClone(sample.si), structuredClone(draft.pages), profile);
        report.form ??= result.blForm ?? null;
        report.drafts.push({ name: draft.name, flags: result.checks.filter(check => PROBLEM.includes(check.status)).length,
          corrections: sample.final ? this.corrections(draft.pages, sample.final, result.checks) : [] });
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

  /** The report as Markdown, worst carriers first, for people to read and to diff between runs. */
  static markdown(reports: SampleJobReport[]): string {
    const percent = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : "-";
    const cell = (text: string) => text.replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 120);
    const summary = SampleEvaluation.summary(reports).sort((a, b) => b.finalFlags / b.jobs - a.finalFlags / a.jobs);
    const lines = [
      "# ผลประเมินระบบตรวจ BL กับงานจริง", "",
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
      if (report.finalFlags.length) {
        lines.push("**แจ้งใน FINAL** (ควรเป็น 0)", "", "| หัวข้อ | สถานะ | SI | BL | หมายเหตุ |", "|---|---|---|---|---|",
          ...report.finalFlags.map(flag => `| ${flag.id} | ${flag.status} | ${cell(flag.expected)} | ${cell(flag.actual)} | ${cell(flag.note ?? "")} |`), "");
      }
      for (const draft of report.drafts) {
        const missed = draft.corrections.filter(correction => !correction.caught);
        lines.push(`**${draft.name}**: แจ้ง ${draft.flags} จุด, จับได้ ${draft.corrections.length - missed.length}/${draft.corrections.length} ช่องที่ถูกสั่งแก้`, "");
        if (missed.length) {
          lines.push("| พลาด | DRAFT | FINAL |", "|---|---|---|",
            ...missed.map(correction => `| ${correction.id} | ${cell(correction.draft)} | ${cell(correction.final)} |`), "");
        }
      }
    }
    return lines.join("\n");
  }
}
