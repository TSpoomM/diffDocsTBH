// Reads hrkpis's own PHP session (file-based, C:\xampp\tmp\sess_<id>) so this app
// can recognize a user who is already logged into hrkpis, without a separate login.
import { readFile, stat } from "fs/promises";
import path from "path";
import type { HrkpisSession, PhpValue } from "@/core/models/auth";
import { PHP_SESSION_COOKIE_NAME } from "./sessionCookieNames";
import { timing } from "./timing";

const SESSION_COOKIE_NAME = PHP_SESSION_COOKIE_NAME;
const SESSION_SAVE_PATH = process.env.PHP_SESSION_SAVE_PATH || "C:\\xampp\\tmp";
const SESSION_MAX_AGE_SECONDS = Number(process.env.PHP_SESSION_MAX_AGE_SECONDS) || 1440;

// PHP session ids only ever contain this character set (session.sid_bits_per_character=6 default).
// Validating against it before building a filesystem path also rules out path traversal.
const VALID_SESSION_ID = /^[a-zA-Z0-9,-]{1,128}$/;

export class HrkpisSessionService {
  private parsePhpValue(raw: Buffer, pos: number): [PhpValue, number] {
    const type = String.fromCharCode(raw[pos]);

    if (type === "s") {
      const colon = raw.indexOf(0x3a, pos + 2);
      const len = parseInt(raw.toString("ascii", pos + 2, colon), 10);
      const dataStart = colon + 2; // skip ':"'
      if (colon < 0 || !Number.isSafeInteger(len) || len < 0 || dataStart + len + 2 > raw.length) {
        throw new Error("Invalid PHP string length");
      }
      if (raw[colon + 1] !== 0x22 || raw[dataStart + len] !== 0x22 || raw[dataStart + len + 1] !== 0x3b) {
        throw new Error("Invalid PHP string delimiter");
      }
      const data = raw.toString("utf8", dataStart, dataStart + len);
      return [data, dataStart + len + 2]; // skip closing '";'
    }
    if (type === "i") {
      const semi = raw.indexOf(0x3b, pos);
      if (semi < 0) throw new Error("Invalid PHP integer");
      return [parseInt(raw.toString("ascii", pos + 2, semi), 10), semi + 1];
    }
    if (type === "d") {
      const semi = raw.indexOf(0x3b, pos);
      if (semi < 0) throw new Error("Invalid PHP float");
      return [parseFloat(raw.toString("ascii", pos + 2, semi)), semi + 1];
    }
    if (type === "b") {
      const semi = raw.indexOf(0x3b, pos);
      if (semi < 0) throw new Error("Invalid PHP boolean");
      return [raw.toString("ascii", pos + 2, semi) === "1", semi + 1];
    }
    if (type === "N") {
      if (raw[pos + 1] !== 0x3b) throw new Error("Invalid PHP null");
      return [null, pos + 2]; // 'N;'
    }
    if (type === "a") {
      const colon = raw.indexOf(0x3a, pos + 2);
      const count = parseInt(raw.toString("ascii", pos + 2, colon), 10);
      if (colon < 0 || !Number.isSafeInteger(count) || count < 0 || raw[colon + 1] !== 0x7b) {
        throw new Error("Invalid PHP array");
      }
      let cursor = colon + 2; // skip ':{'
      const result: Record<string, PhpValue> = {};
      for (let i = 0; i < count; i++) {
        const [key, keyEnd] = this.parsePhpValue(raw, cursor);
        cursor = keyEnd;
        const [value, valueEnd] = this.parsePhpValue(raw, cursor);
        cursor = valueEnd;
        result[String(key)] = value;
      }
      if (raw[cursor] !== 0x7d) throw new Error("Invalid PHP array terminator");
      return [result, cursor + 1]; // skip closing '}'
    }

    throw new Error(`Unsupported PHP serialize type: ${type}`);
  }

  private parsePhpSessionData(raw: Buffer): Record<string, PhpValue> {
    const result: Record<string, PhpValue> = {};
    let pos = 0;
    while (pos < raw.length) {
      const bar = raw.indexOf(0x7c, pos);
      if (bar === -1) break;
      const key = raw.toString("utf8", pos, bar);
      const [value, nextPos] = this.parsePhpValue(raw, bar + 1);
      if (nextPos <= pos || nextPos > raw.length) throw new Error("Invalid PHP session field");
      result[key] = value;
      pos = nextPos;
    }
    return result;
  }

  private toStringOrUndefined(value: PhpValue | undefined): string | undefined {
    if (value === null || value === undefined) return undefined;
    return String(value);
  }

  async readSession(sessionId: string | undefined): Promise<HrkpisSession | null> {
    if (!sessionId || !VALID_SESSION_ID.test(sessionId)) return null;

    const filePath = path.join(SESSION_SAVE_PATH, `sess_${sessionId}`);

    let raw: Buffer;
    try {
      raw = await timing.measure("session file read", async () => {
        const stats = await stat(filePath);
        const ageSeconds = (Date.now() - stats.mtimeMs) / 1000;
        if (ageSeconds > SESSION_MAX_AGE_SECONDS) throw new Error("expired");
        return readFile(filePath);
      });
    } catch {
      return null;
    }

    let data: Record<string, PhpValue>;
    try {
      data = this.parsePhpSessionData(raw);
    } catch {
      return null;
    }

    const userId = this.toStringOrUndefined(data.userId);
    const empId = this.toStringOrUndefined(data.emp_id);
    const userInv = this.toStringOrUndefined(data.userInv);

    if (!userId || !empId || !userInv) return null;

    return {
      userId,
      empId,
      userInv,
      imgProfile: this.toStringOrUndefined(data.imgProfile),
      yearAssessment: this.toStringOrUndefined(data.year_assessment),
    };
  }

  getCookieName() {
    return SESSION_COOKIE_NAME;
  }
}

export const hrkpisSessionService = new HrkpisSessionService();
