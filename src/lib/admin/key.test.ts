/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import {
  ADMIN_KEY_MIN_LENGTH,
  adminKeyMatches,
  createAdminKeyToken,
  getConfiguredAdminKey,
  verifyAdminKeyToken,
} from "./key";

const KEY = "test-admin-key-0123456789abcdef";
const NOW = 1_700_000_000_000;

describe("getConfiguredAdminKey", () => {
  it("returns the trimmed key when it is long enough", () => {
    expect(getConfiguredAdminKey({ ADMIN_KEY: `  ${KEY}  ` })).toBe(KEY);
  });

  it("forgives quotes or a pasted KEY= line, like every other secret", () => {
    expect(getConfiguredAdminKey({ ADMIN_KEY: `"${KEY}"` })).toBe(KEY);
    expect(getConfiguredAdminKey({ ADMIN_KEY: `ADMIN_KEY=${KEY}` })).toBe(KEY);
    expect(getConfiguredAdminKey({ ADMIN_KEY: ` '${KEY}' ` })).toBe(KEY);
  });

  it("treats missing or short keys as not configured", () => {
    expect(getConfiguredAdminKey({})).toBeNull();
    expect(getConfiguredAdminKey({ ADMIN_KEY: "" })).toBeNull();
    expect(getConfiguredAdminKey({ ADMIN_KEY: "short" })).toBeNull();
    expect(getConfiguredAdminKey({ ADMIN_KEY: "x".repeat(ADMIN_KEY_MIN_LENGTH - 1) })).toBeNull();
    expect(getConfiguredAdminKey({ ADMIN_KEY: "x".repeat(ADMIN_KEY_MIN_LENGTH) })).toBe(
      "x".repeat(ADMIN_KEY_MIN_LENGTH),
    );
  });
});

describe("adminKeyMatches", () => {
  it("accepts only the exact key", () => {
    expect(adminKeyMatches(KEY, KEY)).toBe(true);
    expect(adminKeyMatches(`${KEY}x`, KEY)).toBe(false);
    expect(adminKeyMatches(KEY.slice(0, -1), KEY)).toBe(false);
    expect(adminKeyMatches("", KEY)).toBe(false);
    expect(adminKeyMatches(KEY, "")).toBe(false);
  });
});

describe("admin key session tokens", () => {
  it("round-trips: a fresh token verifies", () => {
    const token = createAdminKeyToken(KEY, NOW);
    expect(verifyAdminKeyToken(token, KEY, NOW)).toBe(true);
    expect(verifyAdminKeyToken(token, KEY, NOW + 60_000)).toBe(true);
  });

  it("expires after the session window", () => {
    const token = createAdminKeyToken(KEY, NOW);
    expect(verifyAdminKeyToken(token, KEY, NOW + 12 * 60 * 60 * 1000 + 1000)).toBe(false);
  });

  it("rejects tampered, malformed, and foreign tokens", () => {
    const token = createAdminKeyToken(KEY, NOW);
    const [expiry, signature] = token.split(".") as [string, string];
    expect(verifyAdminKeyToken(`${expiry}.${"0".repeat(signature.length)}`, KEY, NOW)).toBe(false);
    expect(verifyAdminKeyToken(`${Number(expiry) + 9999}.${signature}`, KEY, NOW)).toBe(false);
    expect(verifyAdminKeyToken("not-a-token", KEY, NOW)).toBe(false);
    expect(verifyAdminKeyToken("", KEY, NOW)).toBe(false);
    expect(verifyAdminKeyToken(null, KEY, NOW)).toBe(false);
    expect(verifyAdminKeyToken(undefined, KEY, NOW)).toBe(false);
  });

  it("dies when the configured key rotates", () => {
    const token = createAdminKeyToken(KEY, NOW);
    expect(verifyAdminKeyToken(token, "a-different-admin-key-9876543210", NOW)).toBe(false);
  });

  it("never contains the raw key", () => {
    const token = createAdminKeyToken(KEY, NOW);
    expect(token).not.toContain(KEY);
  });
});
