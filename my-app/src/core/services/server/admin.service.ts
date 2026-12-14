import { adminRepository } from "@/core/repositories/admin.repository";
import type { AdminRole } from "@/core/models/database";

export class InvalidAdminInputError extends Error {}

export class AdminService {
  list() {
    return adminRepository.findAll();
  }

  /** The latest role changes for the role page's history. */
  history() {
    return adminRepository.roleHistory(50);
  }

  async save(payload: unknown, actorId: string) {
    if (!payload || typeof payload !== "object") throw new InvalidAdminInputError("ข้อมูลไม่ถูกต้อง");
    const input = payload as Record<string, unknown>;
    const fsId = typeof input.fsId === "string" || typeof input.fsId === "number"
      ? String(input.fsId).trim() : "";
    const role: AdminRole | null = input.role === "admin" ? "admin"
      : input.role === "super_admin" || input.role === "superAdmin" ? "super_admin" : null;
    if (!fsId || !role) throw new InvalidAdminInputError("กรุณาระบุพนักงานและสิทธิ์");

    return adminRepository.upsert({ fsId, role }, actorId);
  }

  async remove(payload: unknown, actorId: string) {
    if (!payload || typeof payload !== "object") throw new InvalidAdminInputError("ข้อมูลไม่ถูกต้อง");
    const idUser = (payload as Record<string, unknown>).idUser;
    if (typeof idUser !== "number" || !Number.isInteger(idUser) || idUser <= 0) {
      throw new InvalidAdminInputError("รหัส admin ไม่ถูกต้อง");
    }
    return adminRepository.deleteById(idUser, actorId);
  }
}

export const adminService = new AdminService();
