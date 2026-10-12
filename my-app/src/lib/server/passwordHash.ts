import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const SALT_BYTES = 16;
const KEY_BYTES = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;
const SCRYPT_PREFIX = "scrypt-v1";
const SCRYPT_PATTERN = /^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{128})$/;
const LEGACY_SHA1_PATTERN = /^[0-9a-f]{40}$/i;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_BYTES, SCRYPT_OPTIONS, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt);
  return `${SCRYPT_PREFIX}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  const normalizedHash = storedHash.trim();
  const scryptMatch = SCRYPT_PATTERN.exec(normalizedHash);
  if (scryptMatch) {
    const expected = Buffer.from(scryptMatch[2], "hex");
    const actual = await deriveKey(password, Buffer.from(scryptMatch[1], "hex"));
    return { valid: timingSafeEqual(actual, expected), needsUpgrade: false };
  }

  // Existing accounts are upgraded after their first successful login.
  if (LEGACY_SHA1_PATTERN.test(normalizedHash)) {
    const expected = Buffer.from(normalizedHash, "hex");
    const actual = createHash("sha1").update(password).digest();
    const valid = timingSafeEqual(actual, expected);
    return { valid, needsUpgrade: valid };
  }

  return { valid: false, needsUpgrade: false };
}
