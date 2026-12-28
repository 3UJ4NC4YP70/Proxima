/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cleanEnvValue } from "@/lib/env-clean";

/**
 * The ADMIN_KEY gate for the /admin/adminkey dashboard.
 *
 * Pure logic only (no Next.js imports) so it can be unit-tested directly:
 * how the configured key is read, constant-time comparison, and the signed
 * session token stored in the dashboard cookie. The cookie never contains
 * the key itself — only an HMAC of its expiry, signed with the key, so the
 * token dies when the key is rotated and cannot be forged without it.
 *
 * Server-only in practice: the configured key comes from process.env.
 * Never import this from a client component.
 */

export const ADMIN_KEY_MIN_LENGTH = 16;
export const ADMIN_KEY_COOKIE = "proxima-admin-key";
export const ADMIN_KEY_SESSION_SECONDS = 12 * 60 * 60; // 12 hours

const TOKEN_PURPOSE = "proxima-admin-key-dashboard";

/**
 * The configured admin key, or null when it is missing/too short (the
 * dashboard then shows setup instructions instead of a login form).
 * Read through cleanEnvValue like every other secret: a value pasted
 * into the host settings with quotes or a leading `ADMIN_KEY=` must
 * still match the key typed into the form (a trim alone kept them).
 */
export function getConfiguredAdminKey(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const raw = cleanEnvValue(env.ADMIN_KEY, "ADMIN_KEY") ?? "";
  return raw.length >= ADMIN_KEY_MIN_LENGTH ? raw : null;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Constant-time key comparison (lengths are normalized by hashing). */
export function adminKeyMatches(candidate: string, configured: string): boolean {
  if (!candidate || !configured) return false;
  return timingSafeEqual(digest(candidate), digest(configured));
}

function sign(configured: string, expiresAt: number): string {
  return createHmac("sha256", configured).update(`${TOKEN_PURPOSE}:${expiresAt}`).digest("hex");
}

/** `<expiry>.<hmac>` session token for the dashboard cookie. */
export function createAdminKeyToken(configured: string, nowMs: number = Date.now()): string {
  const expiresAt = Math.floor(nowMs / 1000) + ADMIN_KEY_SESSION_SECONDS;
  return `${expiresAt}.${sign(configured, expiresAt)}`;
}

/** True when the token is well-formed, unexpired, and signed by this key. */
export function verifyAdminKeyToken(
  token: string | null | undefined,
  configured: string,
  nowMs: number = Date.now(),
): boolean {
  if (!token || !configured) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expiresText, signature] = parts as [string, string];
  const expiresAt = Number(expiresText);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(nowMs / 1000)) return false;
  const expected = sign(configured, expiresAt);
  if (signature.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
