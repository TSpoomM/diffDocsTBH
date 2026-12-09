import { UserFacingError } from "@/core/errors/userFacingError";
import type { MisreadReportInput } from "@/core/models/compare/misreadReport.model";
import type { OcrPageModel } from "@/core/models/compare/ocrPage.model";
import type { SiBlStatus } from "@/core/models/compare/siBl.model";
import { misreadReportRepository } from "@/core/repositories/misreadReport.repository";

export class MisreadReportNotFoundError extends UserFacingError {
  constructor() {
    super("ไม่พบรายงานนี้แล้ว");
  }
}

const STATUSES: SiBlStatus[] = ["conflict", "missing", "review", "matched"];

export class MisreadReportService {
  private static text(value: unknown, max: number): string {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
  }

  private static pages(value: unknown): OcrPageModel[] {
    if (!Array.isArray(value) || !value.length || value.some(page => !page || typeof page !== "object" || typeof page.page !== "number")) {
      throw new UserFacingError("ไม่มีข้อความของเอกสารที่ตรวจ ส่งรายงานไม่ได้ ลองตรวจใหม่อีกครั้ง");
    }
    return value as OcrPageModel[];
  }

  /** A report from the results page; the documents are required (they are what makes it replayable). */
  static parse(payload: unknown): MisreadReportInput {
    const input = (payload ?? {}) as Record<string, unknown>;
    const text = MisreadReportService.text;
    const checkId = text(input.checkId, 60);
    if (!checkId) throw new UserFacingError("ไม่ได้ระบุหัวข้อที่อ่านผิด");
    const status = STATUSES.find(candidate => candidate === input.status);
    if (!status) throw new UserFacingError("สถานะของหัวข้อไม่ถูกต้อง");
    const raw = (input.pages ?? {}) as Record<string, unknown>;
    return {
      checkId, status, checkLabel: text(input.checkLabel, 200) || checkId,
      expected: text(input.expected, 5000), actual: text(input.actual, 5000),
      correctValue: text(input.correctValue, 2000), comment: text(input.comment, 2000),
      carrier: text(input.carrier, 80) || null, siFile: text(input.siFile, 255), blFile: text(input.blFile, 255),
      pages: { si: MisreadReportService.pages(raw.si), bl: MisreadReportService.pages(raw.bl) },
    };
  }

  private static id(value: unknown): number {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new UserFacingError("ไม่ได้ระบุรายงาน");
    return id;
  }

  list() {
    return misreadReportRepository.findAll();
  }

  async get(id: unknown) {
    const report = await misreadReportRepository.findById(MisreadReportService.id(id));
    if (!report) throw new MisreadReportNotFoundError();
    return report;
  }

  create(payload: unknown, actorId: string) {
    return misreadReportRepository.create(MisreadReportService.parse(payload), actorId);
  }

  async setResolved(payload: unknown, actorId: string) {
    const input = (payload ?? {}) as { id?: unknown; resolved?: unknown };
    const report = await misreadReportRepository.setResolved(MisreadReportService.id(input.id), input.resolved === true, actorId);
    if (!report) throw new MisreadReportNotFoundError();
    return report;
  }
}

export const misreadReportService = new MisreadReportService();
