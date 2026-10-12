import { actionLogRepository } from "@/core/repositories/actionLog.repository";

export class ActionLogService {
  getRecent(rawLimit: string | null) {
    const value = Number(rawLimit ?? 100);
    const limit = Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), 1), 500) : 100;
    return actionLogRepository.findRecent(limit);
  }
}

export const actionLogService = new ActionLogService();
