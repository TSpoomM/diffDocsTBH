import { basePathService } from "./basePath.service";
import { ApiError, httpService, HttpService } from "./http.service";
import type { SampleFileModel, SampleJobModel } from "@/core/models/compare/sample.model";

/** The sample jobs on this machine (/api/samples), and their PDFs as files the compare page can read. */
export class SampleApiService {
  constructor(private readonly http: HttpService) {}

  list(): Promise<SampleJobModel[]> {
    return this.http.data<SampleJobModel[]>("/api/samples");
  }

  /** Where a sample PDF is served, to open it in a new tab. */
  url(path: string): string {
    return basePathService.withBasePath(`/api/samples?file=${encodeURIComponent(path)}`);
  }

  /** A sample PDF as a File, as if it had been dropped on the page. */
  async file(sample: Pick<SampleFileModel, "path" | "fileName">): Promise<File> {
    let response: Response;
    try {
      response = await fetch(this.url(sample.path), { cache: "no-store" });
    } catch {
      throw new ApiError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้", 0);
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { message?: string };
      throw new ApiError(body.message || `โหลดไฟล์ตัวอย่างไม่สำเร็จ (HTTP ${response.status})`, response.status);
    }
    return new File([await response.blob()], sample.fileName, { type: "application/pdf" });
  }
}

export const sampleApiService = new SampleApiService(httpService);
