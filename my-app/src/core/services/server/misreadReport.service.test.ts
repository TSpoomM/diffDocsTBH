import { describe, expect, it, vi } from "vitest";
import { MisreadReportService } from "./misreadReport.service";

// The parser needs no database (vi.mock is hoisted above the import).
vi.mock("@/core/repositories/misreadReport.repository", () => ({ misreadReportRepository: {} }));

const page = { page: 1, text: "BILL OF LADING", confidence: 100, textItems: [] };
const valid = { checkId: "notify", checkLabel: "Notify party", status: "conflict", expected: "A", actual: "B",
  correctValue: " C ", comment: "", carrier: "", siFile: "SI.pdf", blFile: "BL.pdf", pages: { si: [page], bl: [page] } };

describe("MisreadReportService.parse", () => {
  it("keeps the check, the reporter's words and both documents", () => {
    expect(MisreadReportService.parse(valid)).toMatchObject({ checkId: "notify", status: "conflict", correctValue: "C",
      carrier: null, pages: { si: [page], bl: [page] } });
  });

  it("needs the documents, which make the report replayable", () => {
    expect(() => MisreadReportService.parse({ ...valid, pages: { si: [page], bl: [] } })).toThrow("ไม่มีข้อความของเอกสาร");
    expect(() => MisreadReportService.parse({ ...valid, checkId: "" })).toThrow("ไม่ได้ระบุหัวข้อ");
    expect(() => MisreadReportService.parse({ ...valid, status: "bad" })).toThrow("สถานะ");
  });
});
