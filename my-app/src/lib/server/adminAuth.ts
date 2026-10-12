import { currentUserService } from "./currentUser";
import { requestCurrentUserService } from "./requestCurrentUser";
import type { AdminAccess } from "@/core/models/auth";
import { adminRepository } from "@/core/repositories/admin.repository";
import type { AdminRole } from "@/core/models/database";

export class AdminAuthService {
  private getAdminUserIds(): Set<string> {
    const raw = process.env.ADMIN_USER_IDS || "";
    return new Set(
      raw
        .split(",")
        .map((id) => currentUserService.normalizeUserId(id))
        .filter(Boolean)
    );
  }

  async getUserRole(userId: string): Promise<AdminRole | null> {
    const normalizedId = currentUserService.normalizeUserId(userId);
    if (!normalizedId) return null;

    try {
      const admin = await adminRepository.findByFsId(normalizedId);
      return admin?.role === "admin" || admin?.role === "super_admin"
        ? admin.role
        : this.getAdminUserIds().has(normalizedId) ? "admin" : null;
    } catch (error) {
      console.error("Admin role lookup failed", error);
    }

    return this.getAdminUserIds().has(normalizedId) ? "admin" : null;
  }

  async isUserAdmin(userId: string): Promise<boolean> {
    return Boolean(await this.getUserRole(userId));
  }

  async isUserSuperAdmin(userId: string): Promise<boolean> {
    return (await this.getUserRole(userId)) === "super_admin";
  }

  async getAccess(request: Request): Promise<AdminAccess> {
    const userId = await requestCurrentUserService.getCurrentUserId(request);
    const role = await this.getUserRole(userId);
    const isSuperAdmin = role === "super_admin";

    return {
      userId,
      isAdmin: role === "admin" || isSuperAdmin,
      isSuperAdmin,
      role,
      canManageAdmins: isSuperAdmin,
    };
  }

  async requireAdmin(request: Request): Promise<AdminAccess> {
    return this.getAccess(request);
  }
}

export const adminAuthService = new AdminAuthService();
