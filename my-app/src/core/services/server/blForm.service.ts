import { UserFacingError } from "@/core/errors/userFacingError";
import { blFormRepository } from "@/core/repositories/blForm.repository";
import { BlForms } from "@/core/services/compare/blForms";

export class BlFormNotFoundError extends UserFacingError {
  constructor() {
    super("ไม่พบแม่แบบนี้แล้ว อาจถูกลบไปก่อน");
  }
}

export class BlFormService {
  list() {
    return blFormRepository.findAll();
  }

  private static id(payload: unknown): number {
    const id = Number((payload as { id?: unknown } | null)?.id);
    if (!Number.isInteger(id) || id <= 0) throw new UserFacingError("ไม่ได้ระบุฟอร์ม");
    return id;
  }

  /**
   * Saves a new template, or the one `id` names. One template per carrier: a new one for a carrier that
   * already has one replaces it.
   */
  async save(payload: unknown, actorId: string) {
    const form = BlForms.parse(payload);
    const hasId = (payload as { id?: unknown } | null)?.id != null;
    if (!hasId) {
      const same = (await blFormRepository.findAll()).find(saved => BlForms.sameCarrier(saved.carrier, form.carrier));
      if (!same) return blFormRepository.create(form, actorId);
      return (await blFormRepository.update(same.id, form, actorId)) ?? blFormRepository.create(form, actorId);
    }
    const updated = await blFormRepository.update(BlFormService.id(payload), form, actorId);
    if (!updated) throw new BlFormNotFoundError();
    return updated;
  }

  async remove(payload: unknown, actorId: string) {
    const removed = await blFormRepository.deleteById(BlFormService.id(payload), actorId);
    if (!removed) throw new BlFormNotFoundError();
    return removed;
  }
}

export const blFormService = new BlFormService();
