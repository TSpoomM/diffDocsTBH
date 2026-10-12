import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./passwordHash";

describe("password hashes", () => {
  it("stores new passwords with a salted scrypt hash", async () => {
    const first = await hashPassword("correct horse battery staple");
    const second = await hashPassword("correct horse battery staple");
    expect(first).toMatch(/^scrypt-v1\$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword("correct horse battery staple", first)).toEqual({ valid: true, needsUpgrade: false });
    expect(await verifyPassword("wrong", first)).toEqual({ valid: false, needsUpgrade: false });
  });

  it("accepts an existing SHA-1 hash only for migration", async () => {
    const legacy = createHash("sha1").update("old password").digest("hex");
    expect(await verifyPassword("old password", legacy)).toEqual({ valid: true, needsUpgrade: true });
    expect(await verifyPassword("wrong", legacy)).toEqual({ valid: false, needsUpgrade: false });
    expect(await verifyPassword("old password", "invalid hash")).toEqual({ valid: false, needsUpgrade: false });
  });
});
