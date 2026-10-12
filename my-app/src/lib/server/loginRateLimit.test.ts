import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginRateLimiter } from "./loginRateLimit";

const { execute, query } = vi.hoisted(() => ({ execute: vi.fn(), query: vi.fn() }));
vi.mock("./db", () => ({ pool: { execute, query } }));

describe("LoginRateLimiter", () => {
  beforeEach(() => {
    execute.mockReset().mockResolvedValue([{}]);
    query.mockReset().mockResolvedValue([[{ attempts: 1, retryAfter: 740 }]]);
  });

  it("allows five account attempts and blocks the sixth across case variants", async () => {
    const limiter = new LoginRateLimiter();
    const accountKey = createHash("sha256").update("account:alice").digest("hex");
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      query.mockResolvedValueOnce([[{ attempts: 1, retryAfter: 740 }]]);
      query.mockResolvedValueOnce([[{ attempts: attempt, retryAfter: 740 }]]);
      await expect(limiter.consume(attempt % 2 ? " Alice " : "ALICE"))
        .resolves.toBe(attempt === 6 ? 740 : 0);
    }
    expect(execute).toHaveBeenCalledWith(expect.stringContaining("ON DUPLICATE KEY UPDATE"), [accountKey, 6]);
  });

  it("limits a source shared by many account names", async () => {
    const limiter = new LoginRateLimiter();
    query.mockResolvedValueOnce([[{ attempts: 1, retryAfter: 200 }]]);
    query.mockResolvedValueOnce([[{ attempts: 31, retryAfter: 200 }]]);
    await expect(limiter.consume("alice", "192.0.2.1")).resolves.toBe(200);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("clears only the account bucket after a successful login", async () => {
    const limiter = new LoginRateLimiter();
    await limiter.clear("ALICE");
    expect(execute).toHaveBeenLastCalledWith(
      "DELETE FROM tb_login_rate_limit WHERE user_key = ?",
      [createHash("sha256").update("account:alice").digest("hex")],
    );
  });

  it("fails closed when the counter cannot be saved", async () => {
    execute.mockRejectedValue(new Error("database unavailable"));
    await expect(new LoginRateLimiter().consume("alice")).rejects.toThrow("database unavailable");
    expect(query).not.toHaveBeenCalled();
  });
});
