// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGithubOAuthState,
  decryptGithubSecret,
  encryptGithubSecret,
  verifyGithubOAuthState,
} from "./github-crypto";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("GitHub connector cryptography", () => {
  it("encrypts credentials without storing plaintext", () => {
    vi.stubEnv("AUTH_SECRET", "a-test-secret-with-at-least-32-characters");
    const encrypted = encryptGithubSecret("github-secret-token");
    expect(encrypted).not.toContain("github-secret-token");
    expect(encryptGithubSecret("github-secret-token")).not.toBe(encrypted);
    expect(decryptGithubSecret(encrypted)).toBe("github-secret-token");
  });

  it("rejects tampered encrypted credentials", () => {
    vi.stubEnv("AUTH_SECRET", "a-test-secret-with-at-least-32-characters");
    const encrypted = encryptGithubSecret("github-secret-token");
    const parts = encrypted.split(".");
    const data = parts[3]!;
    parts[3] = `${data.startsWith("A") ? "B" : "A"}${data.slice(1)}`;
    expect(() => decryptGithubSecret(parts.join("."))).toThrow();
  });

  it("verifies OAuth state and rejects a different user or nonce", () => {
    vi.stubEnv("AUTH_SECRET", "a-test-secret-with-at-least-32-characters");
    const { state, cookieValue } = createGithubOAuthState(
      "user-1",
      "/settings#settings-connectors",
      "https://example.com/api/connectors/github/callback",
    );
    const payload = verifyGithubOAuthState(state, cookieValue, "user-1");
    expect(payload?.returnTo).toBe("/settings#settings-connectors");
    expect(verifyGithubOAuthState(state, cookieValue, "user-2")).toBeNull();
    expect(verifyGithubOAuthState("wrong-nonce", cookieValue, "user-1")).toBeNull();
    expect(verifyGithubOAuthState(state, `${cookieValue}x`, "user-1")).toBeNull();
  });

  it("rejects expired OAuth state", () => {
    vi.stubEnv("AUTH_SECRET", "a-test-secret-with-at-least-32-characters");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const { state, cookieValue } = createGithubOAuthState(
      "user-1",
      "/app",
      "https://example.com/api/connectors/github/callback",
    );
    vi.setSystemTime(new Date("2026-01-01T00:11:00Z"));
    expect(verifyGithubOAuthState(state, cookieValue, "user-1")).toBeNull();
  });
});
