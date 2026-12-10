import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { UserFacingError } from "@/core/errors/userFacingError";
import type { SampleFileModel, SampleJobModel } from "@/core/models/compare/sample.model";

/** The sample folder is not there, or samples are off (production). */
export class SamplesUnavailableError extends UserFacingError {}

/**
 * Real jobs kept on this machine for testing (src/FileFor100Per: <carrier>/<job>/si, bl, edit). They are
 * confidential and git-ignored: they are read from disk on a developer's machine only, never in production
 * (unless SAMPLES_DIR names a folder on purpose), and nothing is copied or uploaded.
 * Files are named as scripts/eval/run-samples.mjs names them, so the page and the evaluation agree.
 */
export class SampleLibraryService {
  constructor(private readonly root = process.env.SAMPLES_DIR || path.join(process.cwd(), "src", "FileFor100Per")) {}

  private available(): boolean {
    return (Boolean(process.env.SAMPLES_DIR) || process.env.NODE_ENV !== "production") && existsSync(this.root);
  }

  private static pdfs(folder: string): string[] {
    return existsSync(folder) ? readdirSync(folder).filter(file => /\.pdf$/i.test(file)).sort() : [];
  }

  private static folders(folder: string): string[] {
    return readdirSync(folder).filter(entry => statSync(path.join(folder, entry)).isDirectory()).sort();
  }

  /** The order of a draft or edit from its name: "DRAFT 2", "1ST DRAFT", "rev1", "แก้ไข 2"; unnumbered first. */
  static order(name: string): number {
    const number = name.replace(/\.pdf$/i, "").match(/(\d+)\s*(?:ST|ND|RD|TH)\b|(?:DRAFT|EDIT|REV|AMEND|แก้ไข)\s*(\d+)|^(\d+)/i);
    return Number(number?.[1] ?? number?.[2] ?? number?.[3] ?? 0);
  }

  /**
   * A job's PDFs: the SI, the drafts in order, the accepted BL (named FINAL / OBL / "ถูกต้อง", else the
   * highest-numbered BL) and the edit sheets.
   */
  static classify(si: string[], bl: string[], edit: string[]): Omit<SampleFileModel, "path">[] {
    const byOrder = (a: string, b: string) => SampleLibraryService.order(a) - SampleLibraryService.order(b) || a.localeCompare(b);
    const finalBl = bl.find(file => /FINAL|\bOBL\b|ถูกต้อง/i.test(file)) ?? (bl.length > 1 ? [...bl].sort(byOrder).at(-1) : undefined);
    return [
      ...si.map(fileName => ({ fileName, name: "SI", kind: "si" as const })),
      ...bl.filter(file => file !== finalBl).sort(byOrder).map((fileName, index) => ({ fileName, name: `DRAFT${index + 1}`, kind: "draft" as const })),
      ...(finalBl ? [{ fileName: finalBl, name: "FINAL", kind: "final" as const }] : []),
      ...[...edit].sort(byOrder).map((fileName, index) => ({ fileName, name: `EDIT${index + 1}`, kind: "edit" as const })),
    ];
  }

  list(): SampleJobModel[] {
    if (!this.available()) throw new SamplesUnavailableError("ไม่พบโฟลเดอร์ไฟล์ตัวอย่างในเครื่องนี้ (ใช้ได้เฉพาะตอนพัฒนาบนเครื่องที่มีไฟล์)");
    return SampleLibraryService.folders(this.root).flatMap(carrier => SampleLibraryService.folders(path.join(this.root, carrier)).map(job => {
      const folder = path.join(this.root, carrier, job);
      const files = SampleLibraryService.classify(...(["si", "bl", "edit"] as const).map(sub => SampleLibraryService.pdfs(path.join(folder, sub))) as [string[], string[], string[]]);
      const sub = { si: "si", draft: "bl", final: "bl", edit: "edit" } as const;
      const notePath = path.join(folder, "NOTE.txt");
      return { carrier, job, note: existsSync(notePath) ? readFileSync(notePath, "utf8").trim() || null : null,
        files: files.map(file => ({ ...file, path: [carrier, job, sub[file.kind], file.fileName].join("/") })) };
    })).filter(job => job.files.length);
  }

  /** One sample PDF's bytes. Only a PDF inside the sample folder: "..", absolute paths and other files are refused. */
  read(relative: string): { bytes: Buffer; fileName: string } {
    if (!this.available()) throw new SamplesUnavailableError("ไม่พบโฟลเดอร์ไฟล์ตัวอย่างในเครื่องนี้");
    const root = path.resolve(this.root);
    const target = path.resolve(root, relative);
    if (!/\.pdf$/i.test(target) || !target.startsWith(root + path.sep) || !existsSync(target)) {
      throw new UserFacingError("ไม่พบไฟล์ตัวอย่างนี้");
    }
    return { bytes: readFileSync(target), fileName: path.basename(target) };
  }
}

export const sampleLibraryService = new SampleLibraryService();
