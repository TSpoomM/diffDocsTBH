import { httpService, HttpService } from "./http.service";
import type { BlFormInput, BlFormModel } from "@/core/models/compare/blForm.model";

export class BlFormApiService {
  constructor(private readonly http: HttpService) {}

  list(): Promise<BlFormModel[]> {
    return this.http.data<BlFormModel[]>("/api/bl-forms");
  }

  /** Creates the form, or updates it when `id` is given. */
  save(form: BlFormInput, id?: number): Promise<BlFormModel> {
    return this.http.postJson<BlFormModel>("/api/bl-forms", id ? { ...form, id } : form);
  }

  remove(id: number) {
    return this.http.deleteJson("/api/bl-forms", { id });
  }
}

export const blFormApiService = new BlFormApiService(httpService);
