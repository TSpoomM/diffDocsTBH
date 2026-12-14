import { UserFacingError } from "@/core/errors/userFacingError";
import { DuplicateSpellingWordError, spellingWordRepository } from "@/core/repositories/spellingWord.repository";
import { BlSpelling } from "@/core/services/compare/blSpelling";

export class SpellingWordNotFoundError extends UserFacingError {
  constructor() {
    super("ไม่พบคำนี้ในรายการแล้ว");
  }
}

export class SpellingWordService {
  list() {
    return spellingWordRepository.findAll();
  }

  async add(payload: unknown, actorId: string) {
    const word = BlSpelling.parseWord((payload as { word?: unknown } | null)?.word);
    try {
      return await spellingWordRepository.create(word, actorId);
    } catch (error) {
      if (error instanceof DuplicateSpellingWordError) throw new UserFacingError(`มีคำ ${word} อยู่ในรายการแล้ว`);
      throw error;
    }
  }

  async remove(payload: unknown, actorId: string) {
    const id = Number((payload as { id?: unknown } | null)?.id);
    if (!Number.isInteger(id) || id <= 0) throw new UserFacingError("ไม่ได้ระบุคำที่จะลบ");
    const removed = await spellingWordRepository.deleteById(id, actorId);
    if (!removed) throw new SpellingWordNotFoundError();
    return removed;
  }
}

export const spellingWordService = new SpellingWordService();
