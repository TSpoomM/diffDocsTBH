import { httpService, HttpService } from "./http.service";
import type { MisreadReport, MisreadReportInput, MisreadReportSummary } from "@/core/models/compare/misreadReport.model";

export class MisreadReportApiService {
  constructor(private readonly http: HttpService) {}

  list(): Promise<MisreadReportSummary[]> {
    return this.http.data<MisreadReportSummary[]>("/api/misread-reports");
  }

  /** One report with both documents, for replaying it as a test. */
  get(id: number): Promise<MisreadReport> {
    return this.http.data<MisreadReport>(`/api/misread-reports?id=${id}`);
  }

  send(report: MisreadReportInput): Promise<MisreadReportSummary> {
    return this.http.postJson<MisreadReportSummary>("/api/misread-reports", report);
  }

  setResolved(id: number, resolved: boolean): Promise<MisreadReportSummary> {
    return this.http.putJson<MisreadReportSummary>("/api/misread-reports", { id, resolved });
  }
}

export const misreadReportApiService = new MisreadReportApiService(httpService);
