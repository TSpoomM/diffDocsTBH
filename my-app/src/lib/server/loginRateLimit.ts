import { createHash } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { pool } from "./db";

const ACCOUNT_ATTEMPTS = 5;
const SOURCE_ATTEMPTS = 30;
const GLOBAL_ATTEMPTS = 1000;

type AttemptRow = RowDataPacket & { attempts: number; retryAfter: number };

/** MySQL keeps the counter shared across app processes and server restarts. */
export class LoginRateLimiter {
  private attemptsSinceCleanup = 0;

  private bucketKey(kind: string, value: string) {
    return createHash("sha256").update(`${kind}:${value}`).digest("hex");
  }

  private async consumeBucket(key: string, limit: number): Promise<number> {
    await pool.execute(
      `INSERT INTO tb_login_rate_limit (user_key, attempts, expires_at)
       VALUES (?, 1, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE))
       ON DUPLICATE KEY UPDATE
         attempts = IF(expires_at <= UTC_TIMESTAMP(3), 1, LEAST(attempts + 1, ?)),
         expires_at = IF(expires_at <= UTC_TIMESTAMP(3), DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE), expires_at)`,
      [key, limit + 1],
    );
    const [rows] = await pool.query<AttemptRow[]>(
      `SELECT attempts,
         GREATEST(1, CEIL(TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(3), expires_at) / 1000000)) AS retryAfter
       FROM tb_login_rate_limit WHERE user_key = ?`,
      [key],
    );
    const attempt = rows[0];
    return attempt && Number(attempt.attempts) > limit ? Number(attempt.retryAfter) : 0;
  }

  async consume(userInv: string, source?: string): Promise<number> {
    const globalRetry = await this.consumeBucket(this.bucketKey("global", "login"), GLOBAL_ATTEMPTS);
    if (globalRetry > 0) return globalRetry;
    if (source) {
      const sourceRetry = await this.consumeBucket(this.bucketKey("source", source), SOURCE_ATTEMPTS);
      if (sourceRetry > 0) return sourceRetry;
    }
    const accountRetry = await this.consumeBucket(
      this.bucketKey("account", userInv.trim().toLocaleLowerCase("en-US")),
      ACCOUNT_ATTEMPTS,
    );
    this.attemptsSinceCleanup += 1;
    if (this.attemptsSinceCleanup >= 100) {
      this.attemptsSinceCleanup = 0;
      await pool.execute(
        "DELETE FROM tb_login_rate_limit WHERE expires_at < UTC_TIMESTAMP(3) - INTERVAL 1 DAY LIMIT 1000",
      );
    }
    return accountRetry;
  }

  async clear(userInv: string): Promise<void> {
    await pool.execute(
      "DELETE FROM tb_login_rate_limit WHERE user_key = ?",
      [this.bucketKey("account", userInv.trim().toLocaleLowerCase("en-US"))],
    );
  }
}

export const loginRateLimiter = new LoginRateLimiter();
