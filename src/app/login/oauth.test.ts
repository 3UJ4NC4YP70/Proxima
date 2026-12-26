/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { authConfig } from "@/auth.config";
import { isOAuthConfigured } from "@/lib/env";
import { CLEANED_ENV_KEYS } from "@/lib/env-clean";

const KEYS = [
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
  "AUTH_GITHUB_ID",
  "AUTH_GITHUB_SECRET",
] as const;

afterEach(() => {
  for (const key of KEYS) vi.stubEnv(key, "");
  vi.unstubAllEnvs();
});

describe("OAuth providers", () => {
  it("registers Google and GitHub in the shared auth config", () => {
    const ids = authConfig.providers.map((provider) => {
      const resolve = provider as unknown as (() => { id: string }) | { id: string };
      return typeof resolve === "function" ? resolve().id : resolve.id;
    });
    expect(ids).toEqual(expect.arrayContaining(["google", "github"]));
  });

  it("cleans pasted quotes/spaces on the new OAuth secrets", () => {
    expect(CLEANED_ENV_KEYS).toEqual(
      expect.arrayContaining([
        "AUTH_GOOGLE_ID",
        "AUTH_GOOGLE_SECRET",
        "AUTH_GITHUB_ID",
        "AUTH_GITHUB_SECRET",
      ]),
    );
  });

  it("only reports a provider as configured when both its credentials are set", () => {
    expect(isOAuthConfigured("github")).toBe(false);
    expect(isOAuthConfigured("google")).toBe(false);

    vi.stubEnv("AUTH_GITHUB_ID", "123");
    expect(isOAuthConfigured("github")).toBe(false);
    vi.stubEnv("AUTH_GITHUB_SECRET", "secret");
    expect(isOAuthConfigured("github")).toBe(true);

    vi.stubEnv("AUTH_GOOGLE_ID", "456");
    vi.stubEnv("AUTH_GOOGLE_SECRET", "secret");
    expect(isOAuthConfigured("google")).toBe(true);
  });
});
