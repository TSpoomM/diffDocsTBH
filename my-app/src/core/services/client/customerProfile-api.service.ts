import { httpService, HttpService } from "./http.service";
import type { CustomerProfile, CustomerProfileInput } from "@/core/models/compare/customerProfile.model";

export class CustomerProfileApiService {
  constructor(private readonly http: HttpService) {}

  list(): Promise<CustomerProfile[]> {
    return this.http.data<CustomerProfile[]>("/api/customer-profiles");
  }

  save(input: CustomerProfileInput): Promise<CustomerProfile> {
    return this.http.postJson<CustomerProfile>("/api/customer-profiles", input);
  }

  remove(id: number) {
    return this.http.deleteJson("/api/customer-profiles", { id });
  }
}

export const customerProfileApiService = new CustomerProfileApiService(httpService);
