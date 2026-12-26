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

type ResolvedProvider = {
  id: string;
  options?: { allowDangerousEmailAccountLinking?: boolean };
};

function resolveProvider(provider: (typeof authConfig.providers)[number]): ResolvedProvider {
  const resolve = provider as unknown as (() => ResolvedProvider) | ResolvedProvider;
  return typeof resolve === "function" ? resolve() : resolve;
}

describe("OAuth providers", () => {
  it("registers Google and GitHub in the shared auth config", () => {
    const ids = authConfig.providers.map(resolveProvider).map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining(["google", "github"]));
  });

  it("links GitHub sign-in to an existing user with the same email", () => {
    const github = authConfig.providers.map(resolveProvider).find(({ id }) => id === "github");
    expect(github?.options?.allowDangerousEmailAccountLinking).toBe(true);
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
