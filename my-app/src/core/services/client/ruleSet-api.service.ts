import { httpService, HttpService } from "./http.service";
import type { RuleSetInput, RuleSetModel } from "@/core/models/compare/ruleSet.model";

export class RuleSetApiService {
  constructor(private readonly http: HttpService) {}

  list(): Promise<RuleSetModel[]> {
    return this.http.data<RuleSetModel[]>("/api/rule-sets");
  }

  /** Saves the set; the server replaces the one saved for the same carrier or customer. */
  save(set: RuleSetInput): Promise<RuleSetModel> {
    return this.http.postJson<RuleSetModel>("/api/rule-sets", set);
  }

  remove(id: number) {
    return this.http.deleteJson("/api/rule-sets", { id });
  }
}

export const ruleSetApiService = new RuleSetApiService(httpService);
