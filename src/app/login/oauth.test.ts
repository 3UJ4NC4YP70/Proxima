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
  "AUTH_FACEBOOK_ID",
  "AUTH_FACEBOOK_SECRET",
  "AUTH_GITHUB_ID",
  "AUTH_GITHUB_SECRET",
] as const;

afterEach(() => {
  for (const key of KEYS) vi.stubEnv(key, "");
  vi.unstubAllEnvs();
});

describe("OAuth providers", () => {
  it("registers Google, Facebook and GitHub in the shared auth config", () => {
    const ids = authConfig.providers.map((provider) => {
      const resolve = provider as unknown as (() => { id: string }) | { id: string };
      return typeof resolve === "function" ? resolve().id : resolve.id;
    });
    expect(ids).toEqual(expect.arrayContaining(["google", "facebook", "github"]));
  });

  it("cleans pasted quotes/spaces on the new OAuth secrets", () => {
    expect(CLEANED_ENV_KEYS).toEqual(
      expect.arrayContaining([
        "AUTH_FACEBOOK_ID",
        "AUTH_FACEBOOK_SECRET",
        "AUTH_GITHUB_ID",
        "AUTH_GITHUB_SECRET",
      ]),
    );
  });

  it("only reports a provider as configured when both its credentials are set", () => {
    expect(isOAuthConfigured("facebook")).toBe(false);
    expect(isOAuthConfigured("github")).toBe(false);

    vi.stubEnv("AUTH_FACEBOOK_ID", "123");
    expect(isOAuthConfigured("facebook")).toBe(false);
    vi.stubEnv("AUTH_FACEBOOK_SECRET", "secret");
    expect(isOAuthConfigured("facebook")).toBe(true);

    vi.stubEnv("AUTH_GITHUB_ID", "456");
    vi.stubEnv("AUTH_GITHUB_SECRET", "secret");
    expect(isOAuthConfigured("github")).toBe(true);
    expect(isOAuthConfigured("google")).toBe(false);
  });
});
