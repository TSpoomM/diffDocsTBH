import { httpService, HttpService } from "./http.service";
import type { CustomerProfile, CustomerProfileInput, CustomerProfileLog } from "@/core/models/compare/customerProfile.model";

export class CustomerProfileApiService {
  constructor(private readonly http: HttpService) {}

  list(): Promise<CustomerProfile[]> {
    return this.http.data<CustomerProfile[]>("/api/customer-profiles");
  }

  save(input: CustomerProfileInput): Promise<CustomerProfile> {
    return this.http.postJson<CustomerProfile>("/api/customer-profiles", input);
  }

  /** Newest first: one customer's history, or every customer's (deleted ones too) when `profileId` is null. */
  history(profileId: number | null, limit?: number): Promise<CustomerProfileLog[]> {
    const query = new URLSearchParams();
    if (profileId !== null) query.set("profileId", String(profileId));
    if (limit) query.set("limit", String(limit));
    return this.http.data<CustomerProfileLog[]>(`/api/customer-profiles/history?${query}`);
  }

  remove(id: number) {
    return this.http.deleteJson("/api/customer-profiles", { id });
  }
}

export const customerProfileApiService = new CustomerProfileApiService(httpService);
