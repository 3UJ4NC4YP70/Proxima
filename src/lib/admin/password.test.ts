/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  ADMIN_PASSWORD_MIN_LENGTH,
  hashPassword,
  validateAdminPassword,
  verifyPassword,
} from "./password";

describe("hashPassword / verifyPassword", () => {
  it("verifies the original password", async () => {
    const stored = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("correct horse battery staple", stored)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const stored = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("Correct horse battery staple", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("uses the documented scrypt format with a per-hash salt", async () => {
    const stored = await hashPassword("another good password");
    const [scheme, , salt, hash] = stored.split(":");
    expect(scheme).toBe("scrypt");
    expect(salt).toMatch(/^[0-9a-f]{32}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);

    // Same password twice → different salts → different stored strings.
    const again = await hashPassword("another good password");
    expect(again).not.toBe(stored);
    expect(await verifyPassword("another good password", again)).toBe(true);
  });

  it("returns false (never throws) for malformed stored values", async () => {
    expect(await verifyPassword("password", "")).toBe(false);
    expect(await verifyPassword("password", "not-a-hash")).toBe(false);
    expect(await verifyPassword("password", "scrypt:1:zz:zz")).toBe(false);
    expect(await verifyPassword("password", undefined as unknown as string)).toBe(false);
  });
});

describe("validateAdminPassword", () => {
  it("accepts a password at the minimum length", () => {
    expect(validateAdminPassword("x".repeat(ADMIN_PASSWORD_MIN_LENGTH))).toBeNull();
  });

  it("rejects too-short and too-long passwords with a reason", () => {
    expect(validateAdminPassword("x".repeat(ADMIN_PASSWORD_MIN_LENGTH - 1))).toMatch(/at least/);
    expect(validateAdminPassword("x".repeat(201))).toMatch(/200/);
  });
});
