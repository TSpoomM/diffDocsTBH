import { userRepository, type UserRepository } from "@/core/repositories/user.repository";
import { hashPassword, verifyPassword } from "@/lib/server/passwordHash";

export class InvalidLoginInputError extends Error {}

export class AuthService {
  constructor(private readonly users: Pick<UserRepository, "findByUserInv" | "replacePasswordHashIfCurrent"> = userRepository) {}

  async login(payload: unknown) {
    if (!payload || typeof payload !== "object") throw new InvalidLoginInputError("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน");
    const input = payload as Record<string, unknown>;
    const userInv = typeof input.userInv === "string" ? input.userInv.trim() : "";
    const password = typeof input.password === "string" ? input.password : "";
    if (!userInv || !password) throw new InvalidLoginInputError("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน");

    const user = await this.users.findByUserInv(userInv);
    if (!user) return null;
    const verification = await verifyPassword(password, user.passwordInv);
    if (!verification.valid) return null;
    if (verification.needsUpgrade) {
      const upgraded = await this.users.replacePasswordHashIfCurrent(
        user.userInv,
        user.passwordInv,
        await hashPassword(password),
      );
      if (!upgraded) {
        const current = await this.users.findByUserInv(user.userInv);
        if (!current || !(await verifyPassword(password, current.passwordInv)).valid) return null;
      }
    }
    const empId = user.fs_id === null ? user.userInv : String(user.fs_id).trim() || user.userInv;
    return { userInv: user.userInv, empId };
  }

}

export const authService = new AuthService();
