import { basePathService } from "./basePath.service";
import { ApiError, httpService, HttpService } from "./http.service";
import type { BlFormInput, BlFormModel, SampleSide, StoredSampleFiles } from "@/core/models/compare/blForm.model";

export class BlFormApiService {
  constructor(private readonly http: HttpService) {}

  list(): Promise<BlFormModel[]> {
    return this.http.data<BlFormModel[]>("/api/bl-forms");
  }

  /** Creates the form, or updates it when `id` is given. */
  save(form: BlFormInput, id?: number): Promise<BlFormModel> {
    return this.http.postJson<BlFormModel>("/api/bl-forms", id ? { ...form, id } : form);
  }

  /** Keeps the sample SI and BL with the saved template, so changing it later opens them again. */
  saveSampleFiles(id: number, si: File, bl: File): Promise<StoredSampleFiles> {
    const body = new FormData();
    body.set("id", String(id));
    body.set("si", si, si.name);
    body.set("bl", bl, bl.name);
    return this.http.data<StoredSampleFiles>("/api/bl-forms/sample", { method: "POST", body });
  }

  /** A sample PDF kept with the template, as a File under its own name. */
  async sampleFile(id: number, side: SampleSide, fileName: string): Promise<File> {
    let response: Response;
    try {
      response = await fetch(basePathService.withBasePath(`/api/bl-forms/sample?id=${id}&side=${side}`), { cache: "no-store" });
    } catch {
      throw new ApiError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้", 0);
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { message?: string };
      throw new ApiError(body.message || `โหลดไฟล์ตัวอย่างของแม่แบบไม่สำเร็จ (HTTP ${response.status})`, response.status);
    }
    return new File([await response.blob()], fileName, { type: "application/pdf" });
  }

  remove(id: number) {
    return this.http.deleteJson("/api/bl-forms", { id });
  }
}

export const blFormApiService = new BlFormApiService(httpService);
