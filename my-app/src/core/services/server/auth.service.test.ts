import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { UserRepository } from "@/core/repositories/user.repository";
import { AuthService } from "./auth.service";

describe("AuthService", () => {
  it("replaces a legacy hash after a successful login", async () => {
    let storedHash = createHash("sha1").update("secret").digest("hex");
    const users = {
      async findByUserInv(userInv: string) {
        return userInv === "employee" ? { userInv, passwordInv: storedHash, fs_id: 42 } : null;
      },
      async replacePasswordHashIfCurrent(userInv: string, oldHash: string, newHash: string) {
        if (userInv !== "employee" || oldHash !== storedHash) return false;
        storedHash = newHash;
        return true;
      },
    } as Pick<UserRepository, "findByUserInv" | "replacePasswordHashIfCurrent">;
    const auth = new AuthService(users);

    expect(await auth.login({ userInv: "employee", password: "wrong" })).toBeNull();
    expect(storedHash).toMatch(/^[0-9a-f]{40}$/);
    expect(await auth.login({ userInv: "employee", password: "secret" })).toEqual({ userInv: "employee", empId: "42" });
    expect(storedHash).toMatch(/^scrypt-v1\$/);
    expect(await auth.login({ userInv: "employee", password: "secret" })).toEqual({ userInv: "employee", empId: "42" });
  });
});
