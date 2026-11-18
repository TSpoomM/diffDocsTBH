import { UserFacingError } from "@/core/errors/userFacingError";
import { customerProfileRepository, DuplicateCustomerProfileError } from "@/core/repositories/customerProfile.repository";
import { CustomerProfileRules, InvalidCustomerProfileError } from "@/core/services/compare/customerProfile.rules";

export class CustomerProfileNotFoundError extends UserFacingError {
  constructor() {
    super("ไม่พบรายการตรวจของลูกค้านี้");
  }
}

export class CustomerProfileService {
  list() {
    return customerProfileRepository.findAll();
  }

  async save(payload: unknown, actorId: string) {
    const input = CustomerProfileRules.parse(payload);
    try {
      const profile = await customerProfileRepository.save(input, actorId);
      if (!profile) throw new CustomerProfileNotFoundError();
      return profile;
    } catch (error) {
      if (error instanceof DuplicateCustomerProfileError) throw new InvalidCustomerProfileError(`มีลูกค้าชื่อ "${input.name}" อยู่แล้ว`);
      throw error;
    }
  }

  async remove(payload: unknown, actorId: string) {
    const id = payload && typeof payload === "object" ? (payload as Record<string, unknown>).id : undefined;
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) throw new InvalidCustomerProfileError("รหัสลูกค้าไม่ถูกต้อง");
    const profile = await customerProfileRepository.deleteById(id, actorId);
    if (!profile) throw new CustomerProfileNotFoundError();
    return profile;
  }
}

export const customerProfileService = new CustomerProfileService();
