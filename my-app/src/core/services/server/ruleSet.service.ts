import { UserFacingError } from "@/core/errors/userFacingError";
import { ruleSetRepository } from "@/core/repositories/ruleSet.repository";
import { RuleSets } from "@/core/services/compare/ruleSets";

export class RuleSetNotFoundError extends UserFacingError {
  constructor() {
    super("ไม่พบกฎประจำนี้แล้ว อาจถูกลบไปก่อน");
  }
}

export class RuleSetService {
  list() {
    return ruleSetRepository.findAll();
  }

  /** Saves the set; one carrier or customer has one set, so saving the same name again replaces it. */
  async save(payload: unknown, actorId: string) {
    const input = RuleSets.parse(payload);
    const existing = RuleSets.same(await ruleSetRepository.findAll(), input);
    if (!existing) return ruleSetRepository.create(input, actorId);
    const updated = await ruleSetRepository.update(existing.id, input, actorId);
    if (!updated) throw new RuleSetNotFoundError();
    return updated;
  }

  async remove(payload: unknown, actorId: string) {
    const id = Number((payload as { id?: unknown } | null)?.id);
    if (!Number.isInteger(id) || id <= 0) throw new UserFacingError("ไม่ได้ระบุกฎประจำ");
    const removed = await ruleSetRepository.deleteById(id, actorId);
    if (!removed) throw new RuleSetNotFoundError();
    return removed;
  }
}

export const ruleSetService = new RuleSetService();
