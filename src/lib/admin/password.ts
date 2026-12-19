/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Local password hashing for the admin account.
 *
 * Uses Node's built-in scrypt — no new dependencies. Stored format:
 *   `scrypt:<N>:<salt-hex>:<hash-hex>`
 * Verification is constant-time (timingSafeEqual) so a wrong password can't be
 * distinguished from a slow one by response timing.
 */
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

/** Cost parameters. N=2^15 ≈ 32k iterations — strong but well under 100ms. */
const N = 32768;
const R = 8;
const P = 1;
const KEY_LEN = 32;
const SALT_LEN = 16;
const MAXMEM = 64 * 1024 * 1024;

export const ADMIN_PASSWORD_MIN_LENGTH = 12;

/** Hash a plaintext password for storage on the admin user row. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const key = await scrypt(password, salt, KEY_LEN, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt:${N}:${salt.toString("hex")}:${key.toString("hex")}`;
}

/**
 * Constant-time verification against a stored hash.
 * Returns false for any malformed stored value (never throws).
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== "scrypt") return false;

  const [, nRaw, saltHex, hashHex] = parts;
  const cost = Number.parseInt(nRaw ?? "", 10);
  const salt = Buffer.from(saltHex ?? "", "hex");
  const expected = Buffer.from(hashHex ?? "", "hex");
  if (!Number.isFinite(cost) || salt.length === 0 || expected.length === 0) return false;

  try {
    const actual = await scrypt(password, salt, expected.length, {
      N: cost,
      r: R,
      p: P,
      maxmem: MAXMEM,
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Password policy for provisioning and the admin change-password form. */
export function validateAdminPassword(password: string): string | null {
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > 200) return "Password must be 200 characters or fewer.";
  return null;
}
